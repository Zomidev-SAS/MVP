'use server'

/* --------- INGRESO / SALIDA DE VEHÍCULOS DESDE EL PANEL ---------
 * Hace lo mismo que VehiculosApp al guardar (formularios.service.ts + guardar()
 * de FormVehiculo.tsx), pero del lado del servidor:
 *  - el número de formulario lo decide el servidor (nunca el celular),
 *  - el guardado es idempotente: si el celular reintenta tras un corte de red,
 *    no se duplica el formulario,
 *  - quien lo registra queda en user_id y en data.registradoPor (su cuenta),
 *  - las fotos y firmas solo se aceptan si están en el bucket "fotos" del proyecto.
 * El PDF por correo y la copia a Google Sheets van aparte (enviarCopias) para que
 * una demora del correo no ponga en riesgo el guardado.
 */

import { requireRole } from '@/lib/auth/require-role'
import { createClient } from '@/lib/supabase/server'
import { isDevBypassActive } from '@/lib/dev/preview-bypass'
import { ROUTE_PERMISSIONS } from '@/lib/permissions/roles'
import {
  BUCKET_FOTOS,
  EMAIL_REGEX,
  FIRMA_VERIFICA_PATH,
  TEST_FORM_NUMBER_MIN,
  UBICACIONES_PARQUEADERO,
  construirFilaPlana,
  construirPayloadSheets,
  datosDesdeVin,
  marcaDesdeVin,
  normalizarVin,
  type FormularioTipo,
  type FormularioVehiculo,
  type HistorialVin,
} from '@/lib/vehiculos/modelo'

type Supa = Awaited<ReturnType<typeof createClient>>

/* --------- CONFIGURACIÓN --------- */

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '')
const PREFIJO_PUBLICO = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET_FOTOS}/`

/** Mismos correos de QA que la app (formularios aislados, numeración 900001+). */
const TEST_USER_EMAILS = (process.env.VEHICULOS_TEST_USER_EMAILS || 'aledmc@zomidev.com')
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean)
const TEST_EMAIL_DESTINO = (process.env.VEHICULOS_TEST_EMAIL_DESTINO || TEST_USER_EMAILS[0] || '').trim()

const PAGINA = 1000
const MAX_FILAS = 20000

export type ContextoVehiculos = {
  userId: string
  email: string | null
  nombre: string | null
  rol: string
  esPrueba: boolean
  emailPrueba: string
  numeroMinimo: number
  firmaVerificaUrl: string
  prefijoMedia: string
  vistaPrevia: boolean
}

export type IngresoAbierto = {
  id: string
  numero: number
  chasis: string
  marca: string | null
  cliente: string | null
  ciudad: string | null
  fechaIngreso: string | null
  ubicacion: {
    id: string
    bodega: string | null
    texto: string | null
    detalle: string | null
    fecha: string | null
  } | null
}

export type ResultadoGuardado =
  | { ok: true; id: string; numero: number; tipo: FormularioTipo; yaGuardado: boolean }
  | { ok: false; error: string; code?: string }

export type ResultadoCopias = {
  pdf: { ok: boolean; motivo?: string; destinatarios: string[] }
  sheets: { ok: boolean; motivo?: string }
}

export type MiRegistro = {
  id: string
  tipo: FormularioTipo
  numero: number
  chasis: string | null
  marca: string | null
  ubicacion: string | null
  emailDestino: string | null
  creadoEn: string | null
  registradoPor: string | null
}

/* --------- AUTENTICACIÓN Y ALCANCE --------- */

async function autenticar() {
  const auth = await requireRole(ROUTE_PERMISSIONS.vehiculos)
  if (!auth.ok) return { ok: false as const, error: auth.error }
  const email = (auth.user.email || '').trim().toLowerCase() || null
  const esPrueba = !!email && TEST_USER_EMAILS.includes(email)
  return { ok: true as const, user: auth.user, profile: auth.profile, email, esPrueba }
}

/** Producción: esPrueba ausente o false. QA: esPrueba = true (igual que la app). */
function filtrarAlcance<Q>(query: Q, esPrueba: boolean): Q {
  const q = query as unknown as { eq: (c: string, v: string) => Q; or: (f: string) => Q }
  return esPrueba ? q.eq('data->>esPrueba', 'true') : q.or('data->>esPrueba.is.null,data->>esPrueba.eq.false')
}

const numeroMinimo = (esPrueba: boolean) => (esPrueba ? TEST_FORM_NUMBER_MIN : 1)

const firmaVerificaUrl = () => `${PREFIJO_PUBLICO}${FIRMA_VERIFICA_PATH}`

export async function obtenerContextoVehiculos(): Promise<
  { ok: true; contexto: ContextoVehiculos } | { ok: false; error: string }
> {
  if (isDevBypassActive()) {
    return {
      ok: true,
      contexto: {
        userId: 'dev-preview-user',
        email: 'dev@carreraarango.com',
        nombre: 'Vista Previa Dev',
        rol: 'supervisor',
        esPrueba: true,
        emailPrueba: 'dev@carreraarango.com',
        numeroMinimo: TEST_FORM_NUMBER_MIN,
        firmaVerificaUrl: firmaVerificaUrl(),
        prefijoMedia: PREFIJO_PUBLICO,
        vistaPrevia: true,
      },
    }
  }
  const a = await autenticar()
  if (!a.ok) return { ok: false, error: a.error }
  return {
    ok: true,
    contexto: {
      userId: a.user.id,
      email: a.email,
      nombre: a.profile.nombre,
      rol: a.profile.rol,
      esPrueba: a.esPrueba,
      emailPrueba: TEST_EMAIL_DESTINO,
      numeroMinimo: numeroMinimo(a.esPrueba),
      firmaVerificaUrl: firmaVerificaUrl(),
      prefijoMedia: PREFIJO_PUBLICO,
      vistaPrevia: false,
    },
  }
}

/* --------- NUMERACIÓN (global entre dispositivos y usuarios) --------- */

async function numerosOcupados(supabase: Supa, tipo: FormularioTipo, esPrueba: boolean) {
  const ocupados = new Set<number>()
  for (let desde = 0; desde < MAX_FILAS; desde += PAGINA) {
    const { data, error } = await filtrarAlcance(
      supabase
        .from('formularios')
        .select('numero:data->>numeroFormulario')
        .eq('data->>tipoFormulario', tipo),
      esPrueba
    ).range(desde, desde + PAGINA - 1)
    if (error) throw new Error(error.message)
    for (const fila of data ?? []) {
      const n = Number((fila as { numero: unknown }).numero)
      if (Number.isFinite(n) && n > 0) ocupados.add(n)
    }
    if (!data || data.length < PAGINA) break
  }
  return ocupados
}

async function numeroMaximo(supabase: Supa, esPrueba: boolean): Promise<number> {
  const { data, error } = await filtrarAlcance(
    supabase.from('formularios').select('numeroformulario').not('numeroformulario', 'is', null),
    esPrueba
  )
    .order('numeroformulario', { ascending: false })
    .limit(1)
  if (error) throw new Error(error.message)
  const n = Number((data?.[0] as { numeroformulario?: unknown } | undefined)?.numeroformulario)
  return Number.isFinite(n) && n > 0 ? n : 0
}

/** Igual que resolverNumeroFormularioParaIngreso de la app: el preferido si está libre; si no, el siguiente libre. */
async function resolverNumeroIngreso(supabase: Supa, esPrueba: boolean, preferido?: number) {
  const minimo = numeroMinimo(esPrueba)
  const ocupados = await numerosOcupados(supabase, 'ingreso', esPrueba)
  const p = Number(preferido || 0)
  if (Number.isFinite(p) && p >= minimo && !ocupados.has(p)) return p
  const base = Math.max(minimo - 1, await numeroMaximo(supabase, esPrueba))
  let candidato = base + 1
  while (ocupados.has(candidato)) candidato += 1
  return candidato
}

export async function sugerirNumeroIngreso(
  preferido?: number
): Promise<{ ok: true; numero: number } | { ok: false; error: string }> {
  if (isDevBypassActive()) return { ok: true, numero: TEST_FORM_NUMBER_MIN }
  const a = await autenticar()
  if (!a.ok) return { ok: false, error: a.error }
  try {
    const supabase = await createClient()
    return { ok: true, numero: await resolverNumeroIngreso(supabase, a.esPrueba, preferido) }
  } catch (e) {
    return { ok: false, error: mensajeError(e) }
  }
}

/* --------- INGRESOS SIN SALIDA (para parqueadero y salida) --------- */

type FilaLigera = {
  id: string
  tipo: string | null
  numero: string | null
  ingresoId: string | null
  chasis: string | null
  marca: string | null
  cliente: string | null
  ciudad: string | null
  fechaIngreso: string | null
  bodega: string | null
  ubicacion: string | null
  detalle: string | null
  fechaUbicacion: string | null
}

export async function listarIngresosAbiertos(): Promise<
  { ok: true; items: IngresoAbierto[] } | { ok: false; error: string }
> {
  if (isDevBypassActive()) return { ok: true, items: [] }
  const a = await autenticar()
  if (!a.ok) return { ok: false, error: a.error }

  try {
    const supabase = await createClient()
    const filas: FilaLigera[] = []
    for (let desde = 0; desde < MAX_FILAS; desde += PAGINA) {
      const { data, error } = await filtrarAlcance(
        supabase
          .from('formularios')
          .select(
            'id, tipo:data->>tipoFormulario, numero:data->>numeroFormulario, ingresoId:data->>ingresoId, ' +
              'chasis:data->datosGenerales->>chasis, marca:data->datosGenerales->>marca, ' +
              'cliente:data->datosGenerales->>cliente, ciudad:data->datosGenerales->>ciudad, ' +
              'fechaIngreso:data->datosGenerales->>fechaIngreso, bodega:data->>bodegaParqueadero, ' +
              'ubicacion:data->>ubicacionParqueadero, detalle:data->>detalleUbicacion, fechaUbicacion:data->>fechaUbicacion'
          ),
        a.esPrueba
      )
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(desde, desde + PAGINA - 1)
      if (error) throw new Error(error.message)
      filas.push(...((data ?? []) as unknown as FilaLigera[]))
      if (!data || data.length < PAGINA) break
    }
    return { ok: true, items: relacionarIngresos(filas) }
  } catch (e) {
    return { ok: false, error: mensajeError(e) }
  }
}

/** Misma regla que relacionarIngresosConUbicacion de la app (filas de más reciente a más antigua). */
function relacionarIngresos(filas: FilaLigera[]): IngresoAbierto[] {
  const num = (f: FilaLigera) => {
    const n = Number(f.numero)
    return Number.isFinite(n) && n > 0 ? n : 0
  }
  const salidas = new Set(filas.filter((f) => f.tipo === 'salida').map(num).filter((n) => n > 0))
  const ubicPorIngreso = new Map<string, FilaLigera>()
  const ubicPorNumero = new Map<number, FilaLigera>()
  for (const u of filas.filter((f) => f.tipo === 'ubicacion')) {
    if (u.ingresoId && !ubicPorIngreso.has(u.ingresoId)) ubicPorIngreso.set(u.ingresoId, u)
    const n = num(u)
    if (n > 0 && !ubicPorNumero.has(n)) ubicPorNumero.set(n, u)
  }
  return filas
    .filter((f) => f.tipo === 'ingreso' && num(f) > 0 && !salidas.has(num(f)))
    .map((f) => {
      const u = ubicPorIngreso.get(f.id) || ubicPorNumero.get(num(f)) || null
      return {
        id: f.id,
        numero: num(f),
        chasis: f.chasis || '',
        marca: f.marca,
        cliente: f.cliente,
        ciudad: f.ciudad,
        fechaIngreso: f.fechaIngreso,
        ubicacion: u
          ? { id: u.id, bodega: u.bodega, texto: u.ubicacion, detalle: u.detalle, fecha: u.fechaUbicacion }
          : null,
      }
    })
    .sort((x, y) => y.numero - x.numero)
}

async function leerFormulario(supabase: Supa, id: string) {
  const { data, error } = await supabase
    .from('formularios')
    .select('id, user_id, data, created_at')
    .eq('id', id)
    .limit(1)
  if (error) throw new Error(error.message)
  const fila = data?.[0] as { id: string; user_id: string | null; data: FormularioVehiculo; created_at: string } | undefined
  return fila ?? null
}

/** Formulario completo (para armar la salida a partir del ingreso). */
export async function obtenerIngreso(
  id: string
): Promise<{ ok: true; form: FormularioVehiculo } | { ok: false; error: string }> {
  if (isDevBypassActive()) return { ok: false, error: 'No disponible en vista previa.' }
  const a = await autenticar()
  if (!a.ok) return { ok: false, error: a.error }
  try {
    const supabase = await createClient()
    const fila = await leerFormulario(supabase, String(id || ''))
    if (!fila?.data || fila.data.tipoFormulario !== 'ingreso') {
      return { ok: false, error: 'No se encontró ese formulario de ingreso.' }
    }
    if ((fila.data.esPrueba === true) !== a.esPrueba) {
      return { ok: false, error: 'Ese ingreso pertenece a otro modo (prueba/producción).' }
    }
    return { ok: true, form: { ...fila.data, id: fila.id } }
  } catch (e) {
    return { ok: false, error: mensajeError(e) }
  }
}

/* --------- AUTOCOMPLETAR DESDE EL VIN --------- */

export async function autocompletarVin(vin: string): Promise<{
  marca: string | null
  tipo: string | null
  origen: string | null
}> {
  const v = normalizarVin(vin)
  const marcaFab = marcaDesdeVin(v)
  if (isDevBypassActive() || v.length < 11) {
    const r = datosDesdeVin(v, [])
    return { marca: r.marca ?? marcaFab, tipo: r.tipo, origen: r.origen }
  }
  const a = await autenticar()
  if (!a.ok) return { marca: marcaFab, tipo: null, origen: marcaFab ? 'fabricante' : null }
  try {
    const supabase = await createClient()
    const { data } = await filtrarAlcance(
      supabase
        .from('formularios')
        .select('chasis:data->datosGenerales->>chasis, marca:data->datosGenerales->>marca, tipo:data->datosGenerales->>tipo')
        .ilike('data->datosGenerales->>chasis', `${v.slice(0, 8)}%`),
      a.esPrueba
    ).limit(500)
    const r = datosDesdeVin(v, (data ?? []) as unknown as HistorialVin[])
    return { marca: r.marca, tipo: r.tipo, origen: r.origen }
  } catch {
    return { marca: marcaFab, tipo: null, origen: marcaFab ? 'fabricante' : null }
  }
}

/* --------- GUARDAR --------- */

function validarMedia(form: FormularioVehiculo): string | null {
  const urls = [
    ...(form.fotos || []),
    ...(form.videos || []),
    ...(form.croquisUrl ? [form.croquisUrl] : []),
    form.firmas?.entrega?.firma,
    form.firmas?.recibe?.firma,
    form.firmas?.verifica?.firma,
  ].filter((u): u is string => typeof u === 'string' && u.length > 0)
  const malas = urls.filter((u) => !u.startsWith(PREFIJO_PUBLICO) || u.includes('..'))
  if (malas.length) return 'Alguna foto, video o firma no terminó de subir. Vuelve a guardar.'
  if ((form.fotos || []).length > 60) return 'Demasiadas fotos en un solo formulario (máximo 60).'
  if ((form.videos || []).length > 10) return 'Demasiados videos en un solo formulario (máximo 10).'
  return null
}

function validarInspeccion(form: FormularioVehiculo, esPrueba: boolean): string | null {
  const dg = form.datosGenerales
  if (!dg || typeof dg !== 'object') return 'Faltan los datos generales.'
  if (!String(dg.marca || '').trim() || !String(dg.ciudad || '').trim()) {
    return 'Marca y ciudad son obligatorias.'
  }
  const email = esPrueba ? TEST_EMAIL_DESTINO : String(form.emailDestino || '').trim()
  if (!email) return 'Selecciona o escribe un correo destino para el PDF.'
  if (!EMAIL_REGEX.test(email)) return 'El correo destino no tiene un formato válido.'
  const bat = form.tipoFormulario === 'ingreso' ? form.motor?.bateria?.voltajeEntrada : form.motor?.bateria?.voltajeSalida
  if (!Number.isFinite(Number(bat)) || Number(bat) <= 0 || Number(bat) > 100) {
    return 'La medición de batería debe tener decimal (ej: 12.6).'
  }
  for (const k of ['interior', 'motor', 'equipoCarretera', 'vidrios', 'carroceria', 'equipoExt', 'llantas', 'accesorios', 'firmas'] as const) {
    if (!form[k] || typeof form[k] !== 'object') return 'El formulario llegó incompleto. Recarga la página e intenta de nuevo.'
  }
  return null
}

const esUuid = (v: unknown) =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)

export async function guardarFormularioVehiculo(entrada: FormularioVehiculo): Promise<ResultadoGuardado> {
  if (isDevBypassActive()) {
    return { ok: false, error: 'Vista previa sin Supabase: no se guarda nada. Inicia sesión real para registrar.' }
  }
  const a = await autenticar()
  if (!a.ok) return { ok: false, error: a.error, code: 'auth' }

  try {
    if (!entrada || typeof entrada !== 'object') return { ok: false, error: 'Formulario vacío.' }
    const tipo = entrada.tipoFormulario
    if (tipo !== 'ingreso' && tipo !== 'salida' && tipo !== 'ubicacion') {
      return { ok: false, error: 'Tipo de formulario no válido.' }
    }
    if (!esUuid(entrada.id)) return { ok: false, error: 'Identificador de formulario no válido. Recarga la página.' }

    const supabase = await createClient()

    // Si un intento anterior ya quedó guardado (se cortó la red antes de la respuesta), se confirma.
    const previo = await leerFormulario(supabase, entrada.id)
    if (previo) {
      if (previo.user_id === a.user.id && previo.data?.tipoFormulario === tipo) {
        return { ok: true, id: previo.id, numero: Number(previo.data.numeroFormulario) || 0, tipo, yaGuardado: true }
      }
      return { ok: false, error: 'Este formulario ya existe. Recarga la página para empezar uno nuevo.', code: 'duplicate-id' }
    }

    const media = validarMedia(entrada)
    if (media) return { ok: false, error: media, code: 'media' }

    let form: FormularioVehiculo = {
      ...entrada,
      esPrueba: a.esPrueba,
      emailDestino: a.esPrueba ? TEST_EMAIL_DESTINO : String(entrada.emailDestino || '').trim(),
      registradoPor: {
        userId: a.user.id,
        email: a.email,
        nombre: a.profile.nombre,
        rol: a.profile.rol,
      },
      origen: 'panel-web',
      registradoEn: new Date().toISOString(),
    }

    if (tipo === 'ingreso') {
      const err = validarInspeccion(form, a.esPrueba)
      if (err) return { ok: false, error: err }
      delete form.ingresoId
      form.numeroFormulario = await resolverNumeroIngreso(supabase, a.esPrueba, Number(form.numeroFormulario))
    } else {
      // Salida y parqueadero siempre van atados a un ingreso existente y llevan su número.
      if (!form.ingresoId) {
        return { ok: false, error: 'Selecciona un formulario de ingreso.' }
      }
      const ingreso = await leerFormulario(supabase, form.ingresoId)
      if (!ingreso?.data || ingreso.data.tipoFormulario !== 'ingreso') {
        return { ok: false, error: 'El ingreso seleccionado ya no existe. Búscalo de nuevo.' }
      }
      if ((ingreso.data.esPrueba === true) !== a.esPrueba) {
        return { ok: false, error: 'Ese ingreso pertenece a otro modo (prueba/producción).' }
      }
      const numero = Number(ingreso.data.numeroFormulario) || 0
      if (numero <= 0) return { ok: false, error: 'El ingreso seleccionado no tiene número de formulario.' }
      form.numeroFormulario = numero

      const salidas = await numerosOcupados(supabase, 'salida', a.esPrueba)
      if (salidas.has(numero)) {
        return {
          ok: false,
          error: `El formulario #${numero} ya tiene salida registrada. Selecciona otro ingreso.`,
          code: 'duplicate-numero',
        }
      }

      if (tipo === 'salida') {
        const err = validarInspeccion(form, a.esPrueba)
        if (err) return { ok: false, error: err }
      } else {
        const bodega = String(form.bodegaParqueadero || '')
        if (!(UBICACIONES_PARQUEADERO as readonly string[]).includes(bodega)) {
          return { ok: false, error: 'Selecciona en qué ubicación está el vehículo.' }
        }
        form = { ...form, fotos: [], videos: [], croquisUrl: undefined }
      }
    }

    // Inserción con reintento si otro dispositivo tomó el mismo número al mismo tiempo.
    for (let intento = 0; intento < 6; intento++) {
      const { error } = await supabase
        .from('formularios')
        .insert([{ id: form.id, user_id: a.user.id, data: form, ...construirFilaPlana(form) }])

      if (!error) {
        return { ok: true, id: form.id, numero: form.numeroFormulario, tipo, yaGuardado: false }
      }

      const msg = (error.message || '').toLowerCase()
      if (error.code === '23505' && msg.includes('formularios_pkey')) {
        const ya = await leerFormulario(supabase, form.id)
        if (ya && ya.user_id === a.user.id && ya.data?.tipoFormulario === tipo) {
          return { ok: true, id: ya.id, numero: Number(ya.data.numeroFormulario) || 0, tipo, yaGuardado: true }
        }
        return { ok: false, error: 'Conflicto de identificador. Recarga la página e intenta de nuevo.', code: 'duplicate-id' }
      }
      if (error.code === '23505' && (msg.includes('numero') || msg.includes('idx_formularios'))) {
        if (tipo === 'ingreso') {
          form = { ...form, numeroFormulario: await resolverNumeroIngreso(supabase, a.esPrueba) }
          continue
        }
        return {
          ok: false,
          error: `El formulario #${form.numeroFormulario} ya tiene salida registrada.`,
          code: 'duplicate-numero',
        }
      }
      if (error.code === '42501' || msg.includes('row-level security')) {
        return { ok: false, error: 'Tu cuenta no tiene permiso para registrar formularios. Contacta al supervisor.', code: 'rls' }
      }
      return { ok: false, error: `No se pudo guardar: ${error.message}`, code: error.code }
    }
    return { ok: false, error: 'Varios dispositivos guardaron al mismo tiempo. Intenta de nuevo.', code: 'duplicate-numero' }
  } catch (e) {
    return { ok: false, error: mensajeError(e) }
  }
}

/* --------- PDF POR CORREO + GOOGLE SHEETS --------- */

async function enviarSheets(form: FormularioVehiculo): Promise<{ ok: boolean; motivo?: string }> {
  const url = (form.esPrueba ? process.env.SHEETS_TEST_WEBHOOK_URL : process.env.SHEETS_WEBHOOK_URL)?.trim()
  if (!url) return { ok: false, motivo: 'Webhook de Google Sheets no configurado en el servidor.' }
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...construirPayloadSheets(form), esPrueba: form.esPrueba === true }),
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
    })
    const texto = await resp.text().catch(() => '')
    let okJson = false
    try {
      okJson = JSON.parse(texto)?.ok === true
    } catch {
      okJson = false
    }
    return resp.ok || okJson ? { ok: true } : { ok: false, motivo: `Sheets respondió ${resp.status}` }
  } catch (e) {
    return { ok: false, motivo: mensajeError(e) }
  }
}

async function enviarPdf(
  supabase: Supa,
  form: FormularioVehiculo,
  destinatarios: string[]
): Promise<{ ok: boolean; motivo?: string }> {
  const {
    data: { session },
  } = await supabase.auth.getSession()
  if (!session?.access_token) return { ok: false, motivo: 'Sesión expirada. Vuelve a iniciar sesión.' }
  try {
    const resp = await fetch(`${SUPABASE_URL}/functions/v1/generar-pdf-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        email: destinatarios[0],
        emails: destinatarios,
        form,
        esPrueba: form.esPrueba === true,
      }),
      signal: AbortSignal.timeout(120000),
    })
    if (resp.ok) return { ok: true }
    const texto = (await resp.text().catch(() => '')).slice(0, 200)
    return { ok: false, motivo: `El servicio de PDF respondió ${resp.status}${texto ? `: ${texto}` : ''}` }
  } catch (e) {
    return { ok: false, motivo: mensajeError(e) }
  }
}

/**
 * Después de guardar: copia a Google Sheets y PDF por correo, leyendo el formulario
 * tal como quedó en la base (no lo que mande el navegador).
 */
export async function enviarCopias(
  id: string,
  opciones?: { soloPdf?: boolean; email?: string }
): Promise<ResultadoCopias | { error: string }> {
  if (isDevBypassActive()) return { error: 'No disponible en vista previa.' }
  const a = await autenticar()
  if (!a.ok) return { error: a.error }
  try {
    const supabase = await createClient()
    const fila = await leerFormulario(supabase, String(id || ''))
    if (!fila?.data) return { error: 'No se encontró el formulario.' }
    if (fila.user_id !== a.user.id && a.profile.rol !== 'supervisor') {
      return { error: 'Solo quien registró el formulario (o un supervisor) puede reenviar el PDF.' }
    }
    const form: FormularioVehiculo = { ...fila.data, id: fila.id }

    let destino = form.esPrueba ? TEST_EMAIL_DESTINO : String(opciones?.email || form.emailDestino || '').trim()
    if (!EMAIL_REGEX.test(destino)) destino = ''

    const sheets =
      opciones?.soloPdf ? { ok: true } : await enviarSheets(form)

    if (form.tipoFormulario === 'ubicacion') {
      return { pdf: { ok: true, motivo: 'El parqueadero no genera PDF.', destinatarios: [] }, sheets }
    }
    if (!destino) {
      return { pdf: { ok: false, motivo: 'El formulario no tiene correo destino válido.', destinatarios: [] }, sheets }
    }
    const pdf = await enviarPdf(supabase, form, [destino])
    return { pdf: { ...pdf, destinatarios: [destino] }, sheets }
  } catch (e) {
    return { error: mensajeError(e) }
  }
}

/* --------- MIS REGISTROS --------- */

export async function listarMisRegistros(): Promise<{ ok: true; items: MiRegistro[] } | { ok: false; error: string }> {
  if (isDevBypassActive()) return { ok: true, items: [] }
  const a = await autenticar()
  if (!a.ok) return { ok: false, error: a.error }
  try {
    const supabase = await createClient()
    const { data, error } = await filtrarAlcance(
      supabase
        .from('formularios')
        .select(
          'id, created_at, tipo:data->>tipoFormulario, numero:data->>numeroFormulario, ' +
            'chasis:data->datosGenerales->>chasis, marca:data->datosGenerales->>marca, ' +
            'ubicacion:data->>ubicacionParqueadero, email:data->>emailDestino, por:data->registradoPor->>email'
        )
        .eq('user_id', a.user.id),
      a.esPrueba
    )
      .order('created_at', { ascending: false })
      .limit(80)
    if (error) throw new Error(error.message)
    type Fila = {
      id: string
      created_at: string | null
      tipo: FormularioTipo
      numero: string | null
      chasis: string | null
      marca: string | null
      ubicacion: string | null
      email: string | null
      por: string | null
    }
    return {
      ok: true,
      items: ((data ?? []) as unknown as Fila[]).map((f) => ({
        id: f.id,
        tipo: f.tipo,
        numero: Number(f.numero) || 0,
        chasis: f.chasis,
        marca: f.marca,
        ubicacion: f.ubicacion,
        emailDestino: f.email,
        creadoEn: f.created_at,
        registradoPor: f.por,
      })),
    }
  } catch (e) {
    return { ok: false, error: mensajeError(e) }
  }
}

function mensajeError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e || '')
  const lower = msg.toLowerCase()
  if (lower.includes('timeout') || lower.includes('aborted')) return 'El servidor tardó demasiado. Intenta de nuevo.'
  if (lower.includes('fetch failed') || lower.includes('network')) return 'No hay conexión con la base de datos. Intenta de nuevo.'
  return msg || 'Error inesperado.'
}
