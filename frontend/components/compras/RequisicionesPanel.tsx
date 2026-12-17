'use client'

import { Fragment, useCallback, useEffect, useState } from 'react'
import { ChevronRight, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  crearRequisicion,
  eliminarRequisicion,
  fetchOrdenesParaVincular,
  fetchRequisiciones,
  resolverRequisicion,
  vincularRequisicionOrden,
} from '@/lib/supabase/requisiciones-actions'
import {
  ETIQUETA_ESTADO_REQUISICION,
  SERVICIOS_REQUISICION,
  crearRequisicionSchema,
  type CrearRequisicionInput,
  type EstadoRequisicion,
  type OrdenParaVincular,
  type Requisicion,
} from '@/lib/types/requisicion'
import type { Role } from '@/lib/types/database'
import { cn } from '@/lib/utils'

const SELECT_CLASS =
  'h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

const ROLES_CREAN: Role[] = ['supervisor', 'compras', 'produccion', 'metalmecanica', 'instalacion']
const ROLES_APRUEBAN: Role[] = ['produccion', 'supervisor']
const ROLES_VINCULAN: Role[] = ['compras', 'supervisor']

const CLASE_ESTADO: Record<EstadoRequisicion, string> = {
  pendiente: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
  aprobada: 'bg-sky-100 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300',
  rechazada: 'bg-muted text-muted-foreground',
  en_compra: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
}

const FILTROS: Array<{ valor: EstadoRequisicion | 'todas'; etiqueta: string }> = [
  { valor: 'pendiente', etiqueta: 'Por aprobar' },
  { valor: 'aprobada', etiqueta: 'Aprobadas' },
  { valor: 'en_compra', etiqueta: 'En compra' },
  { valor: 'rechazada', etiqueta: 'Rechazadas' },
  { valor: 'todas', etiqueta: 'Todas' },
]

function fecha(valor: string | null | undefined, conHora = false): string {
  if (!valor) return '—'
  const d = new Date(valor.length === 10 ? `${valor}T12:00:00` : valor)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('es-CO', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(conHora ? { hour: 'numeric', minute: '2-digit' } : {}),
    timeZone: 'America/Bogota',
  })
}

function tipoTexto(r: Requisicion): string {
  if (r.tipo === 'bien') return 'Bien'
  const servicio = SERVICIOS_REQUISICION.find((s) => s.valor === r.servicio_tipo)?.etiqueta ?? 'Servicio'
  return r.servicio_tipo === 'otro' && r.servicio_otro ? `Servicio: ${r.servicio_otro}` : `Servicio: ${servicio}`
}

interface ItemForm {
  elemento: string
  especificaciones: string
  unidad: string
  cantidad: string
}

const ITEM_VACIO: ItemForm = { elemento: '', especificaciones: '', unidad: 'und', cantidad: '' }

function NuevaRequisicionDialog({
  abierto,
  onOpenChange,
  onCreada,
}: {
  abierto: boolean
  onOpenChange: (v: boolean) => void
  onCreada: () => void
}) {
  const [tipo, setTipo] = useState<'bien' | 'servicio'>('bien')
  const [servicio, setServicio] = useState<CrearRequisicionInput['servicio_tipo']>('')
  const [servicioOtro, setServicioOtro] = useState('')
  const [destino, setDestino] = useState<'compras' | 'almacen'>('compras')
  const [proceso, setProceso] = useState('')
  const [justificacion, setJustificacion] = useState('')
  const [observaciones, setObservaciones] = useState('')
  const [items, setItems] = useState<ItemForm[]>([{ ...ITEM_VACIO }])
  const [guardando, setGuardando] = useState(false)

  function reiniciar() {
    setTipo('bien')
    setServicio('')
    setServicioOtro('')
    setDestino('compras')
    setProceso('')
    setJustificacion('')
    setObservaciones('')
    setItems([{ ...ITEM_VACIO }])
  }

  async function guardar() {
    const entrada: CrearRequisicionInput = {
      tipo,
      servicio_tipo: tipo === 'servicio' ? servicio : '',
      servicio_otro: servicioOtro,
      destino,
      proceso,
      justificacion,
      observaciones,
      items: items
        .filter((i) => i.elemento.trim() || i.cantidad.trim())
        .map((i) => ({
          elemento: i.elemento,
          especificaciones: i.especificaciones,
          unidad: i.unidad,
          cantidad: Number(i.cantidad),
        })),
    }
    const validado = crearRequisicionSchema.safeParse(entrada)
    if (!validado.success) {
      toast.error(validado.error.issues[0]?.message ?? 'Revisa la requisición.')
      return
    }
    setGuardando(true)
    const res = await crearRequisicion(validado.data)
    setGuardando(false)
    if (!res.ok) {
      toast.error(res.error)
      return
    }
    toast.success(`Requisición N° ${res.id} enviada a Producción para aprobar.`)
    reiniciar()
    onOpenChange(false)
    onCreada()
  }

  return (
    <Dialog open={abierto} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Nueva requisición de bienes y servicios</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="req-tipo">Requisición de</Label>
              <select
                id="req-tipo"
                className={SELECT_CLASS}
                value={tipo}
                onChange={(e) => setTipo(e.target.value as 'bien' | 'servicio')}
              >
                <option value="bien">Bien</option>
                <option value="servicio">Servicio</option>
              </select>
            </div>
            {tipo === 'servicio' && (
              <div className="space-y-1">
                <Label htmlFor="req-servicio">Tipo de servicio</Label>
                <select
                  id="req-servicio"
                  className={SELECT_CLASS}
                  value={servicio}
                  onChange={(e) => setServicio(e.target.value as CrearRequisicionInput['servicio_tipo'])}
                >
                  <option value="">Elige…</option>
                  {SERVICIOS_REQUISICION.map((s) => (
                    <option key={s.valor} value={s.valor}>
                      {s.etiqueta}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {tipo === 'servicio' && servicio === 'otro' && (
              <div className="space-y-1">
                <Label htmlFor="req-servicio-otro">¿Cuál?</Label>
                <Input id="req-servicio-otro" value={servicioOtro} onChange={(e) => setServicioOtro(e.target.value)} />
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="req-destino">Para</Label>
              <select
                id="req-destino"
                className={SELECT_CLASS}
                value={destino}
                onChange={(e) => setDestino(e.target.value as 'compras' | 'almacen')}
              >
                <option value="compras">Compras</option>
                <option value="almacen">Almacén</option>
              </select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="req-proceso">Proceso o estación</Label>
              <Input
                id="req-proceso"
                value={proceso}
                onChange={(e) => setProceso(e.target.value)}
                placeholder="Ej. Soldadura, tapicería, almacén"
              />
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium">Elementos requeridos</p>
            <p className="text-xs text-muted-foreground">
              Si es un bien o servicio crítico (químicos, tapas, telas, tubería, fibra, mecanizados…), escribe las
              especificaciones técnicas completas; sin ellas la requisición se devuelve.
            </p>
            {items.map((item, i) => (
              <div key={i} className="grid grid-cols-[1fr_5rem_5rem_auto] gap-2 sm:grid-cols-[1.2fr_1.6fr_5rem_5rem_auto]">
                <Input
                  aria-label={`Elemento ${i + 1}`}
                  placeholder="Elemento"
                  value={item.elemento}
                  onChange={(e) => setItems((l) => l.map((x, k) => (k === i ? { ...x, elemento: e.target.value } : x)))}
                />
                <Input
                  aria-label={`Especificaciones ${i + 1}`}
                  placeholder="Especificaciones / observaciones"
                  className="col-span-4 sm:col-span-1"
                  value={item.especificaciones}
                  onChange={(e) =>
                    setItems((l) => l.map((x, k) => (k === i ? { ...x, especificaciones: e.target.value } : x)))
                  }
                />
                <Input
                  aria-label={`Unidad ${i + 1}`}
                  placeholder="Und"
                  value={item.unidad}
                  onChange={(e) => setItems((l) => l.map((x, k) => (k === i ? { ...x, unidad: e.target.value } : x)))}
                />
                <Input
                  aria-label={`Cantidad ${i + 1}`}
                  type="number"
                  min={0}
                  step="any"
                  placeholder="Cant."
                  value={item.cantidad}
                  onChange={(e) => setItems((l) => l.map((x, k) => (k === i ? { ...x, cantidad: e.target.value } : x)))}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Quitar elemento ${i + 1}`}
                  disabled={items.length === 1}
                  onClick={() => setItems((l) => l.filter((_, k) => k !== i))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={() => setItems((l) => [...l, { ...ITEM_VACIO }])}>
              <Plus className="mr-1 h-3.5 w-3.5" />
              Agregar elemento
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="req-justificacion">Justificación (opcional)</Label>
              <Textarea
                id="req-justificacion"
                rows={2}
                value={justificacion}
                onChange={(e) => setJustificacion(e.target.value)}
                placeholder="Proveedor ocasional, maquinaria, compra especial…"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="req-observaciones">Observaciones (opcional)</Label>
              <Textarea
                id="req-observaciones"
                rows={2}
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
              />
            </div>
          </div>

          <Button type="button" disabled={guardando} onClick={guardar}>
            {guardando ? 'Enviando…' : 'Enviar requisición'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function DetalleRequisicion({
  r,
  rol,
  usuarioId,
  ordenes,
  onCambio,
}: {
  r: Requisicion
  rol: Role
  usuarioId: string | null
  ordenes: OrdenParaVincular[]
  onCambio: () => void
}) {
  const [motivo, setMotivo] = useState('')
  const [rechazando, setRechazando] = useState(false)
  const [ordenElegida, setOrdenElegida] = useState('')
  const [trabajando, setTrabajando] = useState(false)

  async function ejecutar(accion: () => Promise<{ ok: boolean; error?: string }>, exito: string) {
    setTrabajando(true)
    const res = await accion()
    setTrabajando(false)
    if (res.ok) {
      toast.success(exito)
      onCambio()
    } else {
      toast.error(res.error ?? 'No se pudo completar la acción.')
    }
  }

  const puedeAprobar = r.estado === 'pendiente' && ROLES_APRUEBAN.includes(rol)
  const puedeVincular = (r.estado === 'aprobada' || r.estado === 'en_compra') && ROLES_VINCULAN.includes(rol)
  const puedeBorrar = r.estado === 'pendiente' && (r.solicitante_id === usuarioId || rol === 'supervisor')

  return (
    <div className="space-y-4 py-1 text-sm">
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-2 py-1.5 font-medium">Elemento</th>
              <th className="px-2 py-1.5 font-medium">Especificaciones</th>
              <th className="px-2 py-1.5 font-medium">Und</th>
              <th className="px-2 py-1.5 text-right font-medium">Cantidad</th>
            </tr>
          </thead>
          <tbody>
            {r.items.map((i) => (
              <tr key={i.id} className="border-t">
                <td className="px-2 py-1.5 font-medium">{i.elemento}</td>
                <td className="px-2 py-1.5">{i.especificaciones ?? '—'}</td>
                <td className="px-2 py-1.5">{i.unidad ?? ''}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{i.cantidad.toLocaleString('es-CO')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3 lg:grid-cols-6">
        <div>
          <dt className="text-xs text-muted-foreground">Solicitud</dt>
          <dd>{fecha(r.created_at, true)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{r.estado === 'rechazada' ? 'Rechazada' : 'Aprobación'}</dt>
          <dd>
            {fecha(r.resuelta_at, true)}
            {r.resuelta_por_nombre && <span className="block text-xs text-muted-foreground">{r.resuelta_por_nombre}</span>}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Orden de compra</dt>
          <dd>{r.orden ? r.orden.numero : '—'}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Inicio de la orden</dt>
          <dd>{fecha(r.orden?.fecha_inicio)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Recibo real</dt>
          <dd>{fecha(r.orden?.fecha_recibo)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Cierre</dt>
          <dd>{fecha(r.orden?.fecha_cierre)}</dd>
        </div>
      </dl>
      {r.orden?.proveedor && <p className="text-muted-foreground">Proveedor: {r.orden.proveedor}</p>}
      {r.justificacion && <p>Justificación: {r.justificacion}</p>}
      {r.observaciones && <p>Observaciones: {r.observaciones}</p>}
      {r.motivo_rechazo && <p className="text-destructive">Motivo del rechazo: {r.motivo_rechazo}</p>}

      {(puedeAprobar || puedeVincular || puedeBorrar) && (
        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          {puedeAprobar && !rechazando && (
            <>
              <Button
                size="sm"
                disabled={trabajando}
                onClick={() => ejecutar(() => resolverRequisicion(r.id, true), `Requisición N° ${r.id} aprobada.`)}
              >
                Aprobar
              </Button>
              <Button size="sm" variant="outline" disabled={trabajando} onClick={() => setRechazando(true)}>
                Rechazar
              </Button>
            </>
          )}
          {puedeAprobar && rechazando && (
            <>
              <Input
                className="h-8 max-w-sm"
                placeholder="Motivo del rechazo (ej. faltan especificaciones)"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
              />
              <Button
                size="sm"
                variant="destructive"
                disabled={trabajando || !motivo.trim()}
                onClick={() =>
                  ejecutar(() => resolverRequisicion(r.id, false, motivo), `Requisición N° ${r.id} rechazada.`)
                }
              >
                Confirmar rechazo
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setRechazando(false)}>
                Cancelar
              </Button>
            </>
          )}
          {puedeVincular && (
            <>
              <select
                aria-label="Orden de compra que atiende la requisición"
                className={cn(SELECT_CLASS, 'h-8 max-w-sm')}
                value={ordenElegida}
                onChange={(e) => setOrdenElegida(e.target.value)}
              >
                <option value="">{r.orden ? 'Cambiar la orden…' : 'Elegir la orden de compra…'}</option>
                {ordenes.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.etiqueta}
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                variant="outline"
                disabled={trabajando || !ordenElegida}
                onClick={() =>
                  ejecutar(
                    () => vincularRequisicionOrden(r.id, Number(ordenElegida)),
                    `Requisición N° ${r.id} vinculada a la orden.`
                  )
                }
              >
                Vincular
              </Button>
            </>
          )}
          {puedeBorrar && (
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto text-destructive"
              disabled={trabajando}
              onClick={() => ejecutar(() => eliminarRequisicion(r.id), `Requisición N° ${r.id} eliminada.`)}
            >
              <Trash2 className="mr-1 h-3.5 w-3.5" />
              Eliminar
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

/** Requisiciones de bienes y servicios: se piden, Producción las aprueba y Compras las convierte en orden. */
export function RequisicionesPanel({ rol, usuarioId }: { rol: Role; usuarioId: string | null }) {
  const [filas, setFilas] = useState<Requisicion[]>([])
  const [error, setError] = useState<string | null>(null)
  const [cargando, setCargando] = useState(true)
  const [filtro, setFiltro] = useState<EstadoRequisicion | 'todas'>(ROLES_APRUEBAN.includes(rol) ? 'pendiente' : 'todas')
  const [abiertas, setAbiertas] = useState<Set<number>>(new Set())
  const [dialogo, setDialogo] = useState(false)
  const [ordenes, setOrdenes] = useState<OrdenParaVincular[]>([])

  // Sin setState síncrono: el efecto solo dispara la carga y los datos llegan en el then.
  const recargar = useCallback(() => {
    fetchRequisiciones()
      .then((res) => {
        setFilas(res.filas)
        setError(res.error ?? null)
      })
      .catch((e) => {
        console.error('Failed to load requisiciones:', e)
        setError('No se pudieron cargar las requisiciones.')
      })
      .finally(() => setCargando(false))
    if (ROLES_VINCULAN.includes(rol)) {
      fetchOrdenesParaVincular()
        .then(setOrdenes)
        .catch((e) => console.error('Failed to load ordenes para vincular:', e))
    }
  }, [rol])

  useEffect(() => {
    recargar()
  }, [recargar])

  const visibles = filas.filter((r) => filtro === 'todas' || r.estado === filtro)
  const pendientes = filas.filter((r) => r.estado === 'pendiente').length

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar requisiciones">
          {FILTROS.map((f) => (
            <button
              key={f.valor}
              type="button"
              onClick={() => setFiltro(f.valor)}
              className={cn(
                'rounded-full border px-3 py-1 text-sm transition-colors',
                filtro === f.valor ? 'bg-foreground text-background' : 'bg-card text-muted-foreground hover:bg-accent'
              )}
            >
              {f.etiqueta}
              {f.valor === 'pendiente' && pendientes > 0 && <span className="ml-1 font-semibold">({pendientes})</span>}
            </button>
          ))}
        </div>
        {ROLES_CREAN.includes(rol) && (
          <Button size="sm" className="ml-auto" onClick={() => setDialogo(true)}>
            <Plus className="mr-1 h-3.5 w-3.5" />
            Nueva requisición
          </Button>
        )}
      </div>

      {error && <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm">{error}</p>}

      <div className="overflow-x-auto rounded-md border">
        <Table className="min-w-[720px]">
          <TableHeader>
            <TableRow>
              <TableHead>N°</TableHead>
              <TableHead>Fecha</TableHead>
              <TableHead>Solicitante</TableHead>
              <TableHead>Proceso</TableHead>
              <TableHead>Elementos</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>Orden</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {cargando && filas.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-6 text-center text-muted-foreground">
                  Cargando requisiciones…
                </TableCell>
              </TableRow>
            )}
            {!cargando && visibles.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-6 text-center text-muted-foreground">
                  No hay requisiciones en esta vista.
                </TableCell>
              </TableRow>
            )}
            {visibles.map((r) => {
              const abierta = abiertas.has(r.id)
              return (
                <Fragment key={r.id}>
                  <TableRow
                    className="cursor-pointer"
                    onClick={() =>
                      setAbiertas((prev) => {
                        const s = new Set(prev)
                        if (s.has(r.id)) s.delete(r.id)
                        else s.add(r.id)
                        return s
                      })
                    }
                  >
                    <TableCell className="font-medium tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <ChevronRight
                          aria-hidden="true"
                          className={cn('h-4 w-4 text-muted-foreground transition-transform', abierta && 'rotate-90')}
                        />
                        {r.id}
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{fecha(r.created_at)}</TableCell>
                    <TableCell>{r.solicitante_nombre ?? '—'}</TableCell>
                    <TableCell className="whitespace-normal">
                      {r.proceso ?? '—'}
                      <span className="block text-xs text-muted-foreground">
                        {tipoTexto(r)} · para {r.destino === 'compras' ? 'Compras' : 'Almacén'}
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      {r.items[0]?.elemento ?? '—'}
                      {r.items.length > 1 && (
                        <span className="text-muted-foreground"> y {r.items.length - 1} más</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', CLASE_ESTADO[r.estado])}>
                        {r.estado === 'en_compra' && r.orden?.estado === 'listo'
                          ? 'Cerrada'
                          : ETIQUETA_ESTADO_REQUISICION[r.estado]}
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{r.orden?.numero ?? '—'}</TableCell>
                  </TableRow>
                  {abierta && (
                    <TableRow className="bg-muted/20 hover:bg-muted/20">
                      <TableCell colSpan={7} className="whitespace-normal px-4 py-3">
                        <DetalleRequisicion r={r} rol={rol} usuarioId={usuarioId} ordenes={ordenes} onCambio={recargar} />
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              )
            })}
          </TableBody>
        </Table>
      </div>

      <NuevaRequisicionDialog abierto={dialogo} onOpenChange={setDialogo} onCreada={recargar} />
    </div>
  )
}
