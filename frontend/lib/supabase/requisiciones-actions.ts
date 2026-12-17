'use server'

import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/get-session-user'
import { requireRole } from '@/lib/auth/require-role'
import { isDevBypassActive } from '@/lib/dev/preview-bypass'
import { esMigracionPendiente } from '@/lib/proveedores/errores'
import {
  crearRequisicionSchema,
  type CrearRequisicionInput,
  type OrdenParaVincular,
  type OrdenVinculada,
  type ListadoRequisiciones,
  type Requisicion,
  type RequisicionResultado,
} from '@/lib/types/requisicion'

const MENSAJE_MIGRACION = 'Falta aplicar la migración 084 en Supabase para usar las requisiciones.'

export async function fetchRequisiciones(): Promise<ListadoRequisiciones> {
  if (isDevBypassActive()) return { filas: [] }
  const user = await getSessionUser()
  if (!user) return { filas: [] }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('requisiciones')
    .select(
      'id, tipo, servicio_tipo, servicio_otro, destino, proceso, justificacion, observaciones, estado, solicitante_id, solicitante_nombre, resuelta_por_nombre, resuelta_at, motivo_rechazo, orden_id, vinculada_at, created_at, requisicion_items(id, elemento, especificaciones, unidad, cantidad, orden)'
    )
    .order('created_at', { ascending: false })
    .limit(300)
  if (error) {
    if (esMigracionPendiente(error)) return { filas: [], error: MENSAJE_MIGRACION }
    console.error('Failed to load requisiciones:', error)
    return { filas: [], error: 'No se pudieron cargar las requisiciones.' }
  }

  type Fila = Omit<Requisicion, 'items' | 'orden'> & {
    orden_id: number | null
    requisicion_items: Array<Requisicion['items'][number] & { orden: number }>
  }
  const filas = (data ?? []) as unknown as Fila[]

  // Trazabilidad: datos de las órdenes vinculadas (inicio, recibo real y cierre).
  const ordenIds = [...new Set(filas.map((f) => f.orden_id).filter((v): v is number => v != null))]
  const ordenes = new Map<number, OrdenVinculada>()
  if (ordenIds.length > 0) {
    const { data: ocs } = await supabase
      .from('ordenes_compra')
      .select('id, numero_oc, titulo, estado, fecha_pedido, fecha_cierre, finalizada_at')
      .in('id', ordenIds)
    const { data: items } = await supabase
      .from('orden_compra_items')
      .select('orden_id, proveedor_nombre, cantidad_recibida_at')
      .in('orden_id', ordenIds)
    for (const oc of (ocs ?? []) as Array<Record<string, unknown>>) {
      const propios = (items ?? []).filter((i) => i.orden_id === oc.id)
      const recibos = propios.map((i) => i.cantidad_recibida_at as string | null).filter(Boolean) as string[]
      ordenes.set(Number(oc.id), {
        id: Number(oc.id),
        numero: (oc.numero_oc as string | null) ?? (oc.titulo as string | null) ?? `OC ${oc.id}`,
        estado: String(oc.estado),
        proveedor: (propios[0]?.proveedor_nombre as string | null) ?? null,
        fecha_inicio: (oc.fecha_pedido as string | null) ?? null,
        fecha_recibo: recibos.length > 0 ? recibos.sort().at(-1)! : null,
        fecha_cierre: (oc.fecha_cierre as string | null) ?? null,
      })
    }
  }

  return {
    filas: filas.map(({ requisicion_items, orden_id, ...resto }) => ({
      ...resto,
      items: [...(requisicion_items ?? [])]
        .sort((a, b) => a.orden - b.orden)
        .map(({ orden: _o, ...i }) => (void _o, { ...i, cantidad: Number(i.cantidad) })),
      orden: orden_id != null ? (ordenes.get(orden_id) ?? null) : null,
    })),
  }
}

export async function crearRequisicion(input: CrearRequisicionInput): Promise<RequisicionResultado> {
  const parsed = crearRequisicionSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }

  const auth = await requireRole(['supervisor', 'compras', 'produccion', 'metalmecanica', 'instalacion'])
  if (!auth.ok) return { ok: false, error: auth.error }
  if (isDevBypassActive()) return { ok: false, error: 'No disponible en modo demostración.' }

  const d = parsed.data
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('requisiciones')
    .insert({
      tipo: d.tipo,
      servicio_tipo: d.tipo === 'servicio' ? d.servicio_tipo || null : null,
      servicio_otro: d.tipo === 'servicio' && d.servicio_tipo === 'otro' ? d.servicio_otro || null : null,
      destino: d.destino,
      proceso: d.proceso,
      justificacion: d.justificacion || null,
      observaciones: d.observaciones || null,
    })
    .select('id')
    .single()
  if (error || !data) {
    if (esMigracionPendiente(error)) return { ok: false, error: MENSAJE_MIGRACION }
    console.error('Failed to create requisicion:', error)
    return { ok: false, error: 'No se pudo crear la requisición.' }
  }
  const id = (data as { id: number }).id

  const { error: errorItems } = await supabase.from('requisicion_items').insert(
    d.items.map((it, i) => ({
      requisicion_id: id,
      elemento: it.elemento,
      especificaciones: it.especificaciones || null,
      unidad: it.unidad || null,
      cantidad: it.cantidad,
      orden: i + 1,
    }))
  )
  if (errorItems) {
    console.error('Failed to insert requisicion items:', errorItems)
    await supabase.from('requisiciones').delete().eq('id', id)
    return { ok: false, error: 'No se pudieron guardar los elementos de la requisición.' }
  }
  return { ok: true, id }
}

/** Aprobar o rechazar: Producción (Coordinador de Planta) o el supervisor; se valida en la base. */
export async function resolverRequisicion(
  id: number,
  aprobar: boolean,
  motivo?: string
): Promise<RequisicionResultado> {
  const auth = await requireRole(['produccion', 'supervisor'])
  if (!auth.ok) return { ok: false, error: auth.error }
  if (!aprobar && !motivo?.trim()) return { ok: false, error: 'Escribe el motivo del rechazo.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('rpc_resolver_requisicion', {
    p_id: id,
    p_aprobar: aprobar,
    p_motivo: motivo?.trim() || null,
  })
  if (error) {
    console.error('Failed to resolve requisicion:', error)
    return { ok: false, error: error.message || 'No se pudo resolver la requisición.' }
  }
  return { ok: true }
}

/** Compras deja la requisición enlazada con la orden de compra que la atiende. */
export async function vincularRequisicionOrden(id: number, ordenId: number): Promise<RequisicionResultado> {
  const auth = await requireRole(['compras', 'supervisor'])
  if (!auth.ok) return { ok: false, error: auth.error }

  const supabase = await createClient()
  const { error } = await supabase.rpc('rpc_vincular_requisicion_oc', { p_id: id, p_orden_id: ordenId })
  if (error) {
    console.error('Failed to link requisicion:', error)
    return { ok: false, error: error.message || 'No se pudo vincular la requisición.' }
  }
  return { ok: true }
}

export async function eliminarRequisicion(id: number): Promise<RequisicionResultado> {
  const user = await getSessionUser()
  if (!user) return { ok: false, error: 'Sesión expirada.' }
  const supabase = await createClient()
  const { data, error } = await supabase.from('requisiciones').delete().eq('id', id).select('id')
  if (error || !data || data.length === 0) {
    return { ok: false, error: 'Solo quien la pidió puede borrarla, y solo mientras está por aprobar.' }
  }
  return { ok: true }
}

/** Órdenes en curso para enlazar una requisición aprobada. */
export async function fetchOrdenesParaVincular(): Promise<OrdenParaVincular[]> {
  if (isDevBypassActive()) return []
  const user = await getSessionUser()
  if (!user) return []
  const supabase = await createClient()
  const { data: ocs } = await supabase
    .from('ordenes_compra')
    .select('id, numero_oc, titulo, created_at')
    .eq('estado', 'en_curso')
    .order('created_at', { ascending: false })
    .limit(100)
  const ids = (ocs ?? []).map((o) => o.id as number)
  const { data: items } = ids.length
    ? await supabase.from('orden_compra_items').select('orden_id, proveedor_nombre').in('orden_id', ids)
    : { data: [] as Array<{ orden_id: number; proveedor_nombre: string | null }> }
  return (ocs ?? []).map((o) => {
    const proveedor = (items ?? []).find((i) => i.orden_id === o.id)?.proveedor_nombre
    const numero = (o.numero_oc as string | null) ?? (o.titulo as string | null) ?? `OC ${o.id}`
    return { id: Number(o.id), etiqueta: proveedor ? `${numero} · ${proveedor}` : numero }
  })
}
