'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Loader2, Search, Sparkles, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import {
  CHECKS,
  CIUDADES,
  COMBUSTIBLES,
  EMAIL_DESTINO_ANA,
  EMAIL_REGEX,
  EMPRESA_VERIFICA,
  LOGISTICA_PERSONAS,
  MARCAS,
  MODELO_POR_MARCA,
  aplicarFirmasPorDefecto,
  construirFormularioVacio,
  construirSalidaDesdeIngreso,
  datosDePrueba,
  formatearNovedades,
  marcaDesdeVin,
  normalizarVin,
  parsearBateria,
  type FirmaPersona,
  type FormularioVehiculo,
  type Marca,
  type SeccionChecks,
} from '@/lib/vehiculos/modelo'
import {
  ErrorMedia,
  adjuntoParaBorrador,
  dataUrlABlob,
  idAleatorio,
  rutaAdjunto,
  subirArchivo,
  tipoBase,
  type Adjunto,
  type AdjuntoGuardado,
} from '@/lib/vehiculos/media'
import { borrarArchivo, borrarBorrador, guardarArchivo, guardarBorrador, leerArchivos, leerBorrador } from '@/lib/vehiculos/borrador'
import {
  autocompletarVin,
  guardarFormularioVehiculo,
  obtenerIngreso,
  sugerirNumeroIngreso,
  type ContextoVehiculos,
  type IngresoAbierto,
} from '@/lib/supabase/vehiculos-actions'
import { Campo, CLASE_CAMPO, FirmaPad, GrupoCasillas, Seccion, Selector } from '@/components/vehiculos/piezas'
import { Croquis } from '@/components/vehiculos/Croquis'
import { FotosAdjuntos } from '@/components/vehiculos/FotosAdjuntos'
import { EscanerVin } from '@/components/vehiculos/EscanerVin'
import { esErrorDeSesion, useSesionVehiculos } from '@/components/vehiculos/SesionVehiculos'

type Modo = 'ingreso' | 'salida'

type EstadoGuardado = Omit<Estado, 'adjuntos'> & { adjuntos: AdjuntoGuardado[] }

type Estado = {
  form: FormularioVehiculo
  adjuntos: Adjunto[]
  croquis: { id: string; dataUrl: string; url?: string } | null
  bateria: string
  km: string
  emailOtro: boolean
  entregaManual: boolean
  recibeManual: boolean
}

export type Guardado = {
  id: string
  tipo: Modo
  numero: number
  chasis: string
  ingreso?: FormularioVehiculo
}

const SIN_MANUAL = { entregaManual: false, recibeManual: false }

function estadoInicial(ctx: ContextoVehiculos, modo: Modo, numero: number): Estado {
  const form = aplicarFirmasPorDefecto(
    construirFormularioVacio(numero, modo, undefined, ctx.esPrueba, ctx.emailPrueba),
    modo,
    ctx.firmaVerificaUrl
  )
  return { form, adjuntos: [], croquis: null, bateria: '', km: '', emailOtro: false, ...SIN_MANUAL }
}

/** Una firma que no esté en el almacenamiento del sistema no sirve para el PDF: se pide de nuevo. */
function limpiarFirmasAjenas(form: FormularioVehiculo, prefijo: string): FormularioVehiculo {
  const ok = (f?: string) => (f && (f.startsWith(prefijo) || f.startsWith('data:')) ? f : '')
  return {
    ...form,
    firmas: {
      entrega: { ...form.firmas.entrega, firma: ok(form.firmas.entrega.firma) },
      recibe: { ...form.firmas.recibe, firma: ok(form.firmas.recibe.firma) },
      verifica: { ...form.firmas.verifica, firma: ok(form.firmas.verifica.firma) },
    },
  }
}

export function FormularioInspeccion({
  ctx,
  modo,
  ingresos,
  cargandoIngresos,
  baseIngresoId,
  onGuardado,
  onOcupado,
}: {
  ctx: ContextoVehiculos
  modo: Modo
  ingresos: IngresoAbierto[]
  cargandoIngresos: boolean
  baseIngresoId?: string | null
  onGuardado: (g: Guardado) => void
  onOcupado: (ocupado: boolean) => void
}) {
  const [estado, setEstadoRaw] = useState<Estado | null>(null)
  const estadoRef = useRef<Estado | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [progreso, setProgreso] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [procesandoFotos, setProcesandoFotos] = useState(0)
  const [numeroListoPara, setNumeroListoPara] = useState<string | null>(null)
  const [cargandoBase, setCargandoBase] = useState(false)
  const [vinHint, setVinHint] = useState<string | null>(null)
  const [busqueda, setBusqueda] = useState('')
  const [borradorAviso, setBorradorAviso] = useState(false)
  // Si el teléfono no deja guardar el borrador (sin espacio o modo privado), se avisa.
  const [avisoBorrador, setAvisoBorrador] = useState(false)
  const esIngreso = modo === 'ingreso'
  const { asegurarSesion, pedirInicio, haySesion } = useSesionVehiculos()
  // Guardado que quedó esperando señal: se envía solo cuando vuelve internet.
  const [pendienteSenal, setPendienteSenal] = useState(false)
  const [enLinea, setEnLinea] = useState(true)
  // Archivos ya escritos en el borrador del teléfono (cada uno se escribe una sola vez).
  const persistidos = useRef(new Set<string>())
  // Las escrituras al borrador van en fila para que una vieja no pise a una nueva.
  const cola = useRef<Promise<unknown>>(Promise.resolve())
  const enCola = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const p = cola.current.then(fn, fn)
    cola.current = p.catch(() => undefined)
    return p
  }, [])
  const descartarBorrador = useCallback(
    () =>
      enCola(async () => {
        await borrarBorrador(ctx.userId, modo)
        persistidos.current.clear()
      }),
    [enCola, ctx.userId, modo]
  )

  const setEstado = useCallback((fn: (prev: Estado) => Estado) => {
    setEstadoRaw((prev) => (prev ? fn(prev) : prev))
  }, [])

  useEffect(() => {
    estadoRef.current = estado
  }, [estado])

  const setForm = useCallback(
    (fn: (f: FormularioVehiculo) => FormularioVehiculo) => setEstado((e) => ({ ...e, form: fn(e.form) })),
    [setEstado]
  )

  /* --------- CARGA: borrador del teléfono o formulario nuevo --------- */

  const cargarSalidaDesde = useCallback(
    async (ingresoId: string) => {
      setCargandoBase(true)
      try {
        const r = await obtenerIngreso(ingresoId)
        if (!r.ok) {
          toast.error(r.error)
          return
        }
        const salida = limpiarFirmasAjenas(construirSalidaDesdeIngreso(r.form, ctx.firmaVerificaUrl), ctx.prefijoMedia)
        const nuevo: Estado = {
          form: { ...salida, esPrueba: ctx.esPrueba },
          adjuntos: [],
          croquis: null,
          bateria: '',
          km: '',
          emailOtro: !!salida.emailDestino && salida.emailDestino.toLowerCase() !== EMAIL_DESTINO_ANA,
          ...SIN_MANUAL,
        }
        estadoRef.current = nuevo
        setEstadoRaw(nuevo)
        setBusqueda(r.form.datosGenerales.chasis || '')
      } finally {
        setCargandoBase(false)
      }
    },
    [ctx]
  )

  useEffect(() => {
    let activo = true
    ;(async () => {
      const guardado = await leerBorrador<EstadoGuardado>(ctx.userId, modo)
      let borrador: Estado | null = null
      if (guardado) {
        const lista = (guardado.adjuntos || []) as (AdjuntoGuardado & { bytes?: ArrayBuffer; mime?: string })[]
        const archivos = await leerArchivos(ctx.userId, modo, lista.map((a) => a.id))
        persistidos.current = new Set(archivos.keys())
        const adjuntos: Adjunto[] = []
        for (const g of lista) {
          const { bytes, mime, ...meta } = g
          // Borradores de la versión anterior traían los bytes dentro del formulario.
          const blob = archivos.get(g.id) ?? (bytes && bytes.byteLength ? new Blob([bytes], { type: mime || '' }) : undefined)
          // Fotos que no se pudieron recuperar (ni subidas) se descartan y se avisa.
          if (blob || meta.url) adjuntos.push({ ...meta, blob })
        }
        if (adjuntos.length < lista.length) {
          toast.error('Algunas fotos o videos del borrador no se pudieron recuperar. Vuelve a tomarlos.')
        }
        borrador = { ...guardado, adjuntos }
      }
      if (!activo) return
      if (modo === 'salida' && baseIngresoId && borrador?.form.ingresoId !== baseIngresoId) {
        await cargarSalidaDesde(baseIngresoId)
        return
      }
      if (borrador?.form?.id && borrador.form.tipoFormulario === modo) {
        const restaurado: Estado = {
          ...borrador,
          form: aplicarFirmasPorDefecto({ ...borrador.form, esPrueba: ctx.esPrueba }, modo, ctx.firmaVerificaUrl),
        }
        estadoRef.current = restaurado
        setEstadoRaw(restaurado)
        const dgB = borrador.form.datosGenerales
        setBorradorAviso(!!(dgB?.chasis || dgB?.marca || dgB?.ciudad || borrador.adjuntos?.length || borrador.form.ingresoId))
        if (modo === 'salida') {
          const ing = ingresos.find((i) => i.id === borrador.form.ingresoId)
          setBusqueda(ing?.chasis || borrador.form.datosGenerales.chasis || '')
        }
        return
      }
      const nuevo = estadoInicial(ctx, modo, esIngreso ? ctx.numeroMinimo : 0)
      estadoRef.current = nuevo
      setEstadoRaw(nuevo)
    })()
    return () => {
      activo = false
    }
    // Solo al entrar al modo o cambiar el ingreso base.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo, baseIngresoId, ctx.userId])

  // Número sugerido para el ingreso (el definitivo lo asigna el servidor al guardar).
  const formId = estado?.form.id
  useEffect(() => {
    if (!esIngreso || !formId || ctx.vistaPrevia) return
    let activo = true
    sugerirNumeroIngreso(estadoRef.current?.form.numeroFormulario)
      .then((r) => {
        if (activo && r.ok) setForm((f) => (f.id === formId ? { ...f, numeroFormulario: r.numero } : f))
      })
      .finally(() => activo && setNumeroListoPara(formId))
    return () => {
      activo = false
    }
  }, [esIngreso, formId, ctx.vistaPrevia, setForm])

  // Autoguardado del borrador en el teléfono (incluye fotos y firmas).
  // Los archivos nuevos se escriben una sola vez; los cambios del formulario solo
  // reescriben los datos (antes se copiaban todas las fotos y videos en cada tecla).
  const escribirBorrador = useCallback(
    (e: Estado) =>
      enCola(async () => {
        let ok = true
        const vivos = new Set<string>()
        for (const a of e.adjuntos) {
          // Lo que ya subió se recupera por su URL: no hace falta guardarlo en el teléfono.
          if (!a.blob || a.url) continue
          vivos.add(a.id)
          if (persistidos.current.has(a.id)) continue
          if (await guardarArchivo(ctx.userId, modo, a.id, a.blob)) persistidos.current.add(a.id)
          else ok = false
        }
        for (const id of [...persistidos.current]) {
          if (!vivos.has(id)) {
            await borrarArchivo(ctx.userId, modo, id)
            persistidos.current.delete(id)
          }
        }
        const datos: EstadoGuardado = { ...e, adjuntos: e.adjuntos.map(adjuntoParaBorrador) }
        if (!(await guardarBorrador<EstadoGuardado>(ctx.userId, modo, datos))) ok = false
        if (!ok) setAvisoBorrador(true)
      }),
    [enCola, ctx.userId, modo]
  )

  useEffect(() => {
    if (!estado) return
    const t = setTimeout(() => void escribirBorrador(estado), 600)
    return () => clearTimeout(t)
  }, [estado, escribirBorrador])

  // Si el teléfono pasa la página a segundo plano (llamada, cámara, se apaga la pantalla,
  // se cierra la sesión), se guarda YA, sin esperar el medio segundo del autoguardado.
  useEffect(() => {
    const ahora = () => {
      const e = estadoRef.current
      if (e) void escribirBorrador(e)
    }
    const alOcultar = () => {
      if (document.visibilityState === 'hidden') ahora()
    }
    document.addEventListener('visibilitychange', alOcultar)
    window.addEventListener('pagehide', ahora)
    return () => {
      document.removeEventListener('visibilitychange', alOcultar)
      window.removeEventListener('pagehide', ahora)
      ahora()
    }
  }, [escribirBorrador])

  useEffect(() => {
    onOcupado(guardando)
    if (!guardando) return
    const aviso = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', aviso)
    return () => window.removeEventListener('beforeunload', aviso)
  }, [guardando, onOcupado])

  /* --------- BÚSQUEDA DE INGRESO (salida) --------- */

  const resultados = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    if (!q) return ingresos.slice(0, 25)
    return ingresos
      .filter((i) => i.chasis.toLowerCase().includes(q) || String(i.numero).includes(q))
      .slice(0, 25)
  }, [busqueda, ingresos])

  /* --------- VIN --------- */

  const aplicarVin = async (vinCrudo: string) => {
    const vin = normalizarVin(vinCrudo)
    if (!vin) return
    const llenados: string[] = []
    const actual = estadoRef.current?.form.datosGenerales
    const marcaFab = marcaDesdeVin(vin)
    setForm((f) => {
      const dg = { ...f.datosGenerales, chasis: vin }
      if (marcaFab && !dg.marca) {
        dg.marca = marcaFab
        llenados.push(`marca ${marcaFab}`)
      }
      return { ...f, datosGenerales: dg }
    })
    if (vin.length < 11) return
    const r = await autocompletarVin(vin)
    setForm((f) => {
      const dg = { ...f.datosGenerales }
      if (r.marca && !actual?.marca && !dg.marca) {
        dg.marca = r.marca
        llenados.push(`marca ${r.marca}`)
      }
      const tipo = r.tipo || (dg.marca ? MODELO_POR_MARCA[dg.marca as Marca] : null)
      if (tipo && !dg.tipo) {
        dg.tipo = tipo
        llenados.push(`tipo ${tipo}`)
      }
      return { ...f, datosGenerales: dg }
    })
    const origen =
      r.origen === 'mismo-vin' ? 'vehículo ya registrado' : r.origen === 'mismo-modelo' ? 'mismo modelo registrado antes' : 'fabricante del VIN'
    setVinHint(llenados.length ? `Autocompletado (${origen}): ${Array.from(new Set(llenados)).join(' · ')}.` : null)
  }

  /* --------- GUARDAR --------- */

  // reintento: 1 cuando se llama solo tras volver a entrar (no se reintenta más de una vez).
  const guardar = async (reintento = 0) => {
    const e0 = estadoRef.current
    if (!e0 || guardando) return
    setError(null)

    const fallar = (msg: string) => {
      setError(msg)
      toast.error(msg)
    }

    if (procesandoFotos > 0) return fallar('Espera a que terminen de procesarse las fotos.')
    if (!e0.form.datosGenerales.marca || !e0.form.datosGenerales.ciudad) return fallar('Marca y ciudad son obligatorias.')
    if (modo === 'salida' && !e0.form.ingresoId) return fallar('Selecciona un formulario de ingreso para generar la salida.')
    const email = ctx.esPrueba ? ctx.emailPrueba : (e0.form.emailDestino || '').trim()
    if (!email) return fallar('Selecciona o escribe un correo destino para el PDF.')
    if (!EMAIL_REGEX.test(email)) return fallar('El correo destino no tiene un formato válido.')
    const bateria = parsearBateria(e0.bateria)
    if (bateria === null) {
      return fallar(
        esIngreso
          ? 'La batería de entrada debe tener decimal obligatorio (ej: 12.6 o 12,6).'
          : 'La batería de salida debe tener decimal obligatorio (ej: 12.6 o 12,6).'
      )
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setPendienteSenal(true)
      return fallar('Sin internet. Lo llenado sigue en este teléfono y se enviará solo cuando vuelva la señal (deja esta página abierta).')
    }
    // Antes de subir nada: sesión viva (se renueva sola o se pide la contraseña aquí mismo).
    if (!(await asegurarSesion())) {
      return fallar('Para guardar, vuelve a entrar con tu contraseña. Lo que llenaste sigue en este teléfono.')
    }

    let reintentar = false
    setGuardando(true)
    try {
      const formId = e0.form.id

      // Mientras se guarda el formulario queda bloqueado, así que e0 es lo que se envía.
      // Las URLs se llevan aquí (no desde el estado de React, que se actualiza después).
      const urls = new Map<string, string>(e0.adjuntos.filter((a) => a.url).map((a) => [a.id, a.url!]))

      // 1) Fotos y videos (las ya subidas en un intento anterior se saltan).
      const pendientes = e0.adjuntos.filter((a) => !a.url)
      let hechas = e0.adjuntos.length - pendientes.length
      const total = e0.adjuntos.length
      const subirUno = async (a: Adjunto) => {
        if (!a.blob) throw new ErrorMedia('Una foto ya no está en el teléfono. Quítala y vuelve a tomarla.')
        const tipo = a.tipo === 'video' ? tipoBase(a.blob.type, 'video/mp4') : 'image/jpeg'
        const url = await subirArchivo(
          rutaAdjunto(formId, a, tipo),
          a.blob,
          tipo,
          a.tipo === 'video' ? 'Un video' : 'Una foto'
        )
        urls.set(a.id, url)
        // Se recuerda en el borrador: si algo falla después, no se vuelve a subir.
        setEstado((e) => ({ ...e, adjuntos: e.adjuntos.map((x) => (x.id === a.id ? { ...x, url } : x)) }))
        hechas += 1
        setProgreso(`Subiendo fotos y videos (${hechas} de ${total})…`)
      }
      if (pendientes.length) setProgreso(`Subiendo fotos y videos (${hechas} de ${total})…`)
      // Fotos de a 3 en paralelo; videos uno por uno para no saturar la memoria del teléfono.
      const fotos = pendientes.filter((a) => a.tipo === 'foto')
      for (let i = 0; i < fotos.length; i += 3) {
        await Promise.all(fotos.slice(i, i + 3).map(subirUno))
      }
      for (const v of pendientes.filter((a) => a.tipo === 'video')) await subirUno(v)

      // 2) Croquis.
      let croquisUrl: string | undefined
      const cq = e0.croquis
      if (cq) {
        if (cq.url) croquisUrl = cq.url
        else {
          setProgreso('Subiendo croquis…')
          croquisUrl = await subirArchivo(
            `formularios/${formId}/croquis-${cq.id}.jpg`,
            await dataUrlABlob(cq.dataUrl),
            'image/jpeg',
            'El croquis'
          )
          setEstado((e) => (e.croquis?.id === cq.id ? { ...e, croquis: { ...cq, url: croquisUrl } } : e))
        }
      }

      // 3) Firmas.
      setProgreso('Subiendo firmas…')
      const firmas = { ...e0.form.firmas }
      for (const rol of ['entrega', 'recibe', 'verifica'] as const) {
        const f = firmas[rol].firma
        if (f && f.startsWith('data:')) {
          const url = await subirArchivo(
            `firmas/${formId}/${rol}-${idAleatorio()}.png`,
            await dataUrlABlob(f),
            'image/png',
            'Una firma'
          )
          firmas[rol] = { ...firmas[rol], firma: url }
          setForm((fm) =>
            fm.firmas[rol].firma === f ? { ...fm, firmas: { ...fm.firmas, [rol]: { ...fm.firmas[rol], firma: url } } } : fm
          )
        }
      }

      // 4) Registro en la base (el servidor asigna el número y deja quién lo registró).
      setProgreso('Registrando formulario…')
      const actual = e0
      const final: FormularioVehiculo = {
        ...actual.form,
        tipoFormulario: modo,
        esPrueba: ctx.esPrueba,
        emailDestino: email,
        fotos: actual.adjuntos.filter((a) => a.tipo === 'foto').map((a) => urls.get(a.id) || ''),
        videos: actual.adjuntos.filter((a) => a.tipo === 'video').map((a) => urls.get(a.id) || ''),
        croquisUrl,
        firmas,
        motor: {
          ...actual.form.motor,
          bateria: {
            ...actual.form.motor.bateria,
            ...(esIngreso ? { voltajeEntrada: bateria } : { voltajeSalida: bateria }),
          },
        },
      }
      if (final.fotos.some((u) => !u) || (final.videos || []).some((u) => !u)) {
        throw new ErrorMedia('Alguna foto no se subió correctamente. Intenta guardar de nuevo.')
      }

      const r = await guardarFormularioVehiculo(final)
      if (!r.ok) {
        if (r.code === 'duplicate-numero' && esIngreso) {
          const s = await sugerirNumeroIngreso()
          if (s.ok) setForm((f) => ({ ...f, numeroFormulario: s.numero }))
        }
        throw new ErrorMedia(r.code === 'auth' ? `${r.error} Tus datos siguen guardados en este teléfono.` : r.error)
      }

      await descartarBorrador()
      setBorradorAviso(false)
      onGuardado({
        id: r.id,
        tipo: modo,
        numero: r.numero,
        chasis: final.datosGenerales.chasis,
        ingreso: esIngreso ? { ...final, id: r.id, numeroFormulario: r.numero } : undefined,
      })
      // Formulario limpio para el siguiente vehículo.
      const siguiente = estadoInicial(ctx, modo, esIngreso ? r.numero + 1 : 0)
      estadoRef.current = siguiente
      setEstadoRaw(siguiente)
      setBusqueda('')
      setVinHint(null)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) {
      const msg = e instanceof ErrorMedia ? e.mensaje : 'No se pudo guardar. Revisa la conexión e intenta de nuevo; nada se perdió.'
      const enLineaAhora = typeof navigator === 'undefined' || navigator.onLine !== false
      // Un error que no es de las fotos (la acción no respondió) puede ser la sesión vencida.
      const sinSesion = esErrorDeSesion(msg) || (!(e instanceof ErrorMedia) && enLineaAhora && !(await haySesion()))
      if (sinSesion) {
        // La sesión se venció a mitad del guardado: se pide la contraseña y se sigue solo.
        setProgreso('Tu sesión se cerró: entra de nuevo para terminar de guardar…')
        reintentar = reintento === 0 && (await pedirInicio())
        if (!reintentar) fallar('Para guardar, vuelve a entrar con tu contraseña. Lo que llenaste sigue en este teléfono.')
      } else if (!enLineaAhora) {
        setPendienteSenal(true)
        fallar('Se fue la señal. Lo llenado sigue en este teléfono y se enviará solo cuando vuelva (deja esta página abierta).')
      } else {
        fallar(msg)
      }
    } finally {
      setGuardando(false)
      setProgreso(null)
    }
    // Lo ya subido queda marcado, así que el reintento sigue desde donde iba.
    if (reintentar) setTimeout(() => void guardarRef.current(1), 0)
  }
  const guardarRef = useRef(guardar)
  useEffect(() => {
    guardarRef.current = guardar
  })

  // Señal: aviso en pantalla y envío automático de lo que quedó esperando.
  useEffect(() => {
    const actualizar = () => setEnLinea(navigator.onLine)
    actualizar()
    window.addEventListener('online', actualizar)
    window.addEventListener('offline', actualizar)
    return () => {
      window.removeEventListener('online', actualizar)
      window.removeEventListener('offline', actualizar)
    }
  }, [])
  useEffect(() => {
    if (!pendienteSenal || !enLinea) return
    // Un momento para que la conexión se estabilice antes de reintentar.
    const t = setTimeout(() => {
      setPendienteSenal(false)
      toast.info('Volvió la señal: enviando el formulario…')
      void guardarRef.current()
    }, 2500)
    return () => clearTimeout(t)
  }, [pendienteSenal, enLinea])

  if (!estado || cargandoBase) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
        <Loader2 className="size-5 animate-spin" /> Cargando formulario…
      </div>
    )
  }

  const { form } = estado
  const cargandoNumero = esIngreso && !ctx.vistaPrevia && numeroListoPara !== form.id
  const dg = form.datosGenerales
  const entregaEsLogistica = modo === 'salida'
  const recibeEsLogistica = modo === 'ingreso'
  const salidaSinIngreso = modo === 'salida' && !form.ingresoId
  const bloqueado = guardando

  const setDg = (cambios: Partial<FormularioVehiculo['datosGenerales']>) =>
    setForm((f) => ({ ...f, datosGenerales: { ...f.datosGenerales, ...cambios } }))
  const setCheck = (seccion: SeccionChecks, clave: string, valor: boolean) =>
    setForm((f) => ({ ...f, [seccion]: { ...(f[seccion] as Record<string, unknown>), [clave]: valor } }))
  const setPersona = (rol: 'entrega' | 'recibe' | 'verifica', cambios: Partial<FirmaPersona>) =>
    setForm((f) => ({ ...f, firmas: { ...f.firmas, [rol]: { ...f.firmas[rol], ...cambios } } }))

  return (
    <div className="space-y-4 pb-28">
      {/* Encabezado con número */}
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">{esIngreso ? 'Ingreso' : 'Salida'}</p>
          <p className="text-lg font-semibold">{esIngreso ? 'Recepción del vehículo' : 'Entrega del vehículo'}</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-muted-foreground">{esIngreso ? 'No. sugerido' : 'No. formulario'}</p>
          <p className="text-2xl font-bold tabular-nums">
            {cargandoNumero ? <Loader2 className="ml-auto size-5 animate-spin" /> : form.numeroFormulario > 0 ? form.numeroFormulario : '—'}
          </p>
        </div>
      </div>

      {!enLinea || pendienteSenal ? (
        <div className="sticky top-14 z-20 rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm text-sky-900">
          {!enLinea
            ? 'Sin internet. Puedes seguir llenando: todo se guarda en este teléfono.'
            : 'Volvió la señal, enviando…'}
          {pendienteSenal && !enLinea ? ' El formulario se enviará solo cuando vuelva la señal; no cierres esta página.' : null}
        </div>
      ) : null}

      {borradorAviso ? (
        <div className="flex items-start justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <span>Se recuperó el formulario que estabas llenando en este teléfono.</span>
          <button
            type="button"
            className="shrink-0 font-medium underline"
            onClick={async () => {
              if (!confirm('¿Descartar lo que llevabas y empezar uno nuevo?')) return
              await descartarBorrador()
              const nuevo = estadoInicial(ctx, modo, esIngreso ? form.numeroFormulario : 0)
              estadoRef.current = nuevo
              setEstadoRaw(nuevo)
              setBusqueda('')
              setBorradorAviso(false)
            }}
          >
            Empezar de cero
          </button>
        </div>
      ) : null}

      {avisoBorrador ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Este teléfono no permite guardar el borrador (poco espacio o navegación privada). No cierres esta página hasta guardar.
        </div>
      ) : null}

      {ctx.esPrueba ? (
        <div className="space-y-2 rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm text-sky-900">
          <p className="font-semibold">Modo prueba activo</p>
          <p>
            Formularios aislados de producción (números desde {ctx.numeroMinimo}). El PDF va solo a {ctx.emailPrueba}.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setForm((f) => {
                const s = datosDePrueba(f.numeroFormulario, modo, ctx.emailPrueba)
                return aplicarFirmasPorDefecto(
                  { ...f, ...s, datosGenerales: modo === 'salida' ? f.datosGenerales : { ...f.datosGenerales, ...s.datosGenerales! } },
                  modo,
                  ctx.firmaVerificaUrl
                )
              })
              setEstado((e) => ({ ...e, bateria: esIngreso ? '12.6' : '12.4', km: esIngreso ? '12500' : e.km }))
            }}
          >
            <Sparkles /> Rellenar datos de prueba
          </Button>
        </div>
      ) : null}

      {/* --------- DATOS GENERALES --------- */}
      <Seccion titulo="Datos generales">
        {modo === 'salida' ? (
          <Campo label="Formulario de ingreso" htmlFor="buscar-ingreso" ayuda="Busca por VIN o número y toca el vehículo que sale.">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                id="buscar-ingreso"
                className={cn(CLASE_CAMPO, 'pl-9')}
                placeholder={cargandoIngresos ? 'Cargando ingresos…' : 'Buscar por VIN o número'}
                value={busqueda}
                disabled={bloqueado}
                onChange={(e) => setBusqueda(e.target.value)}
              />
            </div>
            {form.ingresoId ? (
              <div className="flex items-center justify-between rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
                <span>
                  Ingreso No. <b>{form.numeroFormulario}</b> · {dg.chasis || 'Sin VIN'}
                </span>
                <button
                  type="button"
                  disabled={bloqueado}
                  className="font-medium underline"
                  onClick={() => {
                    const nuevo = estadoInicial(ctx, 'salida', 0)
                    estadoRef.current = nuevo
                    setEstadoRaw(nuevo)
                    setBusqueda('')
                  }}
                >
                  Cambiar
                </button>
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto rounded-lg border border-border">
                {cargandoIngresos ? (
                  <p className="flex items-center gap-2 p-3 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" /> Cargando ingresos disponibles…
                  </p>
                ) : resultados.length ? (
                  resultados.map((i) => (
                    <button
                      key={i.id}
                      type="button"
                      className="block w-full border-b border-border px-3 py-2.5 text-left last:border-0 hover:bg-muted active:bg-muted"
                      onClick={() => void cargarSalidaDesde(i.id)}
                    >
                      <p className="text-sm font-medium">
                        No. {i.numero} · {i.chasis || 'Sin VIN'}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {[i.marca, i.cliente || 'Cliente sin nombre', i.fechaIngreso].filter(Boolean).join(' · ')}
                        {i.ubicacion?.texto ? ` · ${i.ubicacion.texto}` : ''}
                      </p>
                    </button>
                  ))
                ) : (
                  <p className="p-3 text-sm text-muted-foreground">
                    {ingresos.length ? 'No hay resultados para esa búsqueda.' : 'No hay ingresos pendientes de salida.'}
                  </p>
                )}
              </div>
            )}
          </Campo>
        ) : null}

        <fieldset disabled={bloqueado || salidaSinIngreso} className="space-y-3 disabled:opacity-60">
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo label="Ciudad" htmlFor="ciudad">
              <Selector id="ciudad" value={dg.ciudad} onChange={(ciudad) => setDg({ ciudad })} opciones={CIUDADES} placeholder="Selecciona una ciudad" />
            </Campo>
            <Campo label="Marca" htmlFor="marca">
              <Selector
                id="marca"
                value={dg.marca}
                onChange={(marca) => setDg({ marca, tipo: dg.tipo || MODELO_POR_MARCA[marca as Marca] || '' })}
                opciones={dg.marca && !(MARCAS as readonly string[]).includes(dg.marca) ? [dg.marca, ...MARCAS] : MARCAS}
                placeholder="Selecciona una marca"
              />
            </Campo>
          </div>

          <Campo label="VIN (No. de identificación)" htmlFor="vin" ayuda={vinHint || 'Escríbelo o escanea el código de barras del VIN.'}>
            <div className="flex gap-2">
              <input
                id="vin"
                className={cn(CLASE_CAMPO, 'font-mono uppercase')}
                placeholder="VIN"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                value={dg.chasis}
                onChange={(e) => {
                  setVinHint(null)
                  setDg({ chasis: e.target.value.toUpperCase() })
                }}
                onBlur={(e) => {
                  if (esIngreso && normalizarVin(e.target.value).length >= 11 && (!dg.marca || !dg.tipo)) void aplicarVin(e.target.value)
                }}
              />
              <EscanerVin onVin={(v) => void aplicarVin(v)} />
            </div>
          </Campo>

          <Campo label="Tipo de carrocería / vehículo" htmlFor="tipo">
            <input id="tipo" className={CLASE_CAMPO} placeholder="Tipo" value={dg.tipo} onChange={(e) => setDg({ tipo: e.target.value })} />
          </Campo>

          {ctx.esPrueba ? (
            <Campo label="Correo destino (prueba)">
              <input className={CLASE_CAMPO} value={ctx.emailPrueba} readOnly disabled />
            </Campo>
          ) : (
            <Campo label="Correo destino del PDF" htmlFor="email">
              <Selector
                id="email"
                value={estado.emailOtro ? '__otro__' : EMAIL_DESTINO_ANA}
                onChange={(v) => {
                  if (v === '__otro__') {
                    setEstado((e) => ({
                      ...e,
                      emailOtro: true,
                      form: {
                        ...e.form,
                        emailDestino: (e.form.emailDestino || '').toLowerCase() === EMAIL_DESTINO_ANA ? '' : e.form.emailDestino,
                      },
                    }))
                  } else {
                    setEstado((e) => ({ ...e, emailOtro: false, form: { ...e.form, emailDestino: EMAIL_DESTINO_ANA } }))
                  }
                }}
                opciones={[
                  { valor: EMAIL_DESTINO_ANA, label: EMAIL_DESTINO_ANA },
                  { valor: '__otro__', label: 'Otro (escribir correo)' },
                ]}
              />
              {estado.emailOtro ? (
                <input
                  className={CLASE_CAMPO}
                  type="email"
                  inputMode="email"
                  autoCapitalize="none"
                  placeholder="Escribe otro correo destino"
                  value={form.emailDestino || ''}
                  onChange={(e) => setForm((f) => ({ ...f, emailDestino: e.target.value.trim() }))}
                />
              ) : null}
            </Campo>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Campo label={esIngreso ? 'Kilometraje ingreso' : 'Kilometraje salida'} htmlFor="km">
              <div className="relative">
                <input
                  id="km"
                  className={cn(CLASE_CAMPO, 'pr-12')}
                  inputMode="decimal"
                  placeholder={esIngreso ? 'Ej. 45200' : 'Kilometraje'}
                  value={estado.km}
                  onChange={(e) => {
                    const km = e.target.value.replace(/[^\d.,]/g, '')
                    const n = parseFloat(km.replace(',', '.'))
                    setEstado((s) => ({ ...s, km, form: { ...s.form, datosGenerales: { ...s.form.datosGenerales, kilometraje: Number.isNaN(n) ? 0 : n } } }))
                  }}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">KM</span>
              </div>
            </Campo>
            <Campo label={esIngreso ? 'Fecha ingreso' : 'Fecha salida'} htmlFor="fecha">
              <input
                id="fecha"
                type="date"
                className={CLASE_CAMPO}
                value={(esIngreso ? dg.fechaIngreso : dg.fechaSalida || '').slice(0, 10)}
                onChange={(e) => setDg(esIngreso ? { fechaIngreso: e.target.value } : { fechaSalida: e.target.value })}
              />
            </Campo>
          </div>
        </fieldset>
      </Seccion>

      <fieldset disabled={bloqueado || salidaSinIngreso} className="space-y-4 disabled:opacity-60">
        <Seccion titulo="Interior">
          <GrupoCasillas items={CHECKS.interior} valores={form.interior} onChange={(k, v) => setCheck('interior', k, v)} />
          <div className="grid grid-cols-2 gap-3">
            <Campo label="Cinturones" htmlFor="cinturones">
              <input
                id="cinturones"
                className={CLASE_CAMPO}
                inputMode="numeric"
                placeholder="Número"
                value={form.interior.cinturones > 0 ? String(form.interior.cinturones) : ''}
                onChange={(e) => setForm((f) => ({ ...f, interior: { ...f.interior, cinturones: Number(e.target.value.replace(/\D/g, '')) || 0 } }))}
              />
            </Campo>
            <Campo label="Llaves de encendido" htmlFor="llaves">
              <Selector
                id="llaves"
                value={String(form.interior.llavesEncendido || 1)}
                onChange={(v) => setForm((f) => ({ ...f, interior: { ...f.interior, llavesEncendido: Number(v) || 1 } }))}
                opciones={['1', '2']}
              />
            </Campo>
          </div>
        </Seccion>

        <Seccion titulo="Motor">
          <GrupoCasillas items={CHECKS.motor} valores={form.motor as unknown as Record<string, boolean>} onChange={(k, v) => setCheck('motor', k, v)} />
        </Seccion>

        <Seccion titulo="Equipo de carretera">
          <GrupoCasillas items={CHECKS.equipoCarretera} valores={form.equipoCarretera} onChange={(k, v) => setCheck('equipoCarretera', k, v)} />
        </Seccion>

        <Seccion titulo="Vidrios">
          <GrupoCasillas items={CHECKS.vidrios} valores={form.vidrios} onChange={(k, v) => setCheck('vidrios', k, v)} />
        </Seccion>

        <Seccion titulo="Carrocería">
          <GrupoCasillas items={CHECKS.carroceria} valores={form.carroceria} onChange={(k, v) => setCheck('carroceria', k, v)} />
        </Seccion>

        <Seccion titulo="Batería">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/vehiculos/bateria.jpeg" alt="Batería" className="mx-auto h-36 w-auto object-contain" />
          <Campo
            label={esIngreso ? 'Batería: medición de entrada (voltios)' : 'Batería: medición de salida (voltios)'}
            htmlFor="bateria"
            ayuda="Obligatorio, con decimal (ej. 12.6)."
          >
            <input
              id="bateria"
              className={CLASE_CAMPO}
              inputMode="decimal"
              placeholder={esIngreso ? 'Voltaje entrada (V)' : 'Voltaje salida (V)'}
              value={estado.bateria}
              onChange={(e) => {
                const v = e.target.value.replace(/\s+/g, '')
                setEstado((s) => ({ ...s, bateria: v }))
              }}
            />
          </Campo>
          <GrupoCasillas
            items={[['cambiar', 'Cambiar batería']] as const}
            valores={form.motor.bateria}
            onChange={(_, v) => setForm((f) => ({ ...f, motor: { ...f.motor, bateria: { ...f.motor.bateria, cambiar: v } } }))}
          />
        </Seccion>

        <Seccion titulo="Equipamiento">
          <GrupoCasillas items={CHECKS.equipoExt} valores={form.equipoExt} onChange={(k, v) => setCheck('equipoExt', k, v)} />
        </Seccion>

        <Seccion titulo="Llantas">
          <GrupoCasillas items={CHECKS.llantas} valores={form.llantas} onChange={(k, v) => setCheck('llantas', k, v)} />
        </Seccion>

        <Seccion titulo="Combustible">
          <div className="grid grid-cols-2 gap-2">
            {COMBUSTIBLES.map((c) => (
              <button
                key={c.valor}
                type="button"
                onClick={() => setForm((f) => ({ ...f, motor: { ...f.motor, combustible: c.valor } }))}
                className={cn(
                  'min-h-11 rounded-lg border px-3 text-sm font-medium',
                  form.motor.combustible === c.valor ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-background'
                )}
              >
                {c.label}
              </button>
            ))}
          </div>
        </Seccion>

        <Seccion titulo="Accesorios">
          {(['acc1', 'acc2', 'acc3', 'acc4', 'acc5'] as const).map((k, i) => (
            <input
              key={k}
              className={CLASE_CAMPO}
              placeholder={`Accesorio ${i + 1}`}
              value={form.accesorios[k]}
              onChange={(e) => setForm((f) => ({ ...f, accesorios: { ...f.accesorios, [k]: e.target.value } }))}
            />
          ))}
        </Seccion>

        <Seccion titulo="Novedades">
          <Textarea
            className="min-h-28 text-base"
            placeholder="Novedades"
            value={form.observaciones}
            onChange={(e) => setForm((f) => ({ ...f, observaciones: formatearNovedades(e.target.value) }))}
          />
        </Seccion>

        <Seccion titulo="Registro fotográfico">
          <Croquis
            valor={estado.croquis?.dataUrl ?? null}
            onCambio={(d) => setEstado((e) => ({ ...e, croquis: d ? { id: idAleatorio(), dataUrl: d } : null }))}
          />
          <FotosAdjuntos
            adjuntos={estado.adjuntos}
            deshabilitado={bloqueado}
            onProcesando={setProcesandoFotos}
            onCambio={(fn) => setEstado((e) => ({ ...e, adjuntos: fn(e.adjuntos) }))}
          />
        </Seccion>

        {/* --------- ENTREGA --------- */}
        <Seccion titulo={entregaEsLogistica ? 'Entrega (logística Carrera Arango)' : 'Entrega (transportador)'}>
          {entregaEsLogistica ? (
            <PersonaLogistica
              persona={form.firmas.entrega}
              manual={estado.entregaManual}
              onManual={(m) => setEstado((e) => ({ ...e, entregaManual: m }))}
              onCambio={(c) => setPersona('entrega', c)}
            />
          ) : (
            <PersonaTransportador persona={form.firmas.entrega} etiquetaEmpresa="Empresa transportadora" etiquetaNombre="Nombre completo del conductor" onCambio={(c) => setPersona('entrega', c)} />
          )}
          <FirmaPad
            key={`entrega-${form.id}`}
            label={entregaEsLogistica ? 'Firma entrega (logística)' : 'Firma entrega'}
            valor={form.firmas.entrega.firma}
            permitirFoto
            onCambio={(firma) => setPersona('entrega', { firma })}
          />
        </Seccion>

        {/* --------- RECIBE --------- */}
        <Seccion titulo={recibeEsLogistica ? 'Recibe (logística Carrera Arango)' : 'Recibe (transportador)'}>
          {recibeEsLogistica ? (
            <PersonaLogistica
              persona={form.firmas.recibe}
              manual={estado.recibeManual}
              onManual={(m) => setEstado((e) => ({ ...e, recibeManual: m }))}
              onCambio={(c) => setPersona('recibe', c)}
            />
          ) : (
            <PersonaTransportador persona={form.firmas.recibe} etiquetaEmpresa="Empresa receptora" etiquetaNombre="Nombre completo" onCambio={(c) => setPersona('recibe', c)} />
          )}
          <FirmaPad
            key={`recibe-${form.id}`}
            label={recibeEsLogistica ? 'Firma recibe (logística)' : 'Firma recibe'}
            valor={form.firmas.recibe.firma}
            permitirFoto
            onCambio={(firma) => setPersona('recibe', { firma })}
          />
        </Seccion>

        {/* --------- VERIFICA --------- */}
        <Seccion titulo="Verifica (gerencia administrativa)">
          <div className="grid gap-3 sm:grid-cols-3">
            <Campo label="Empresa">
              <Input className="h-11" value={form.firmas.verifica.empresa} readOnly disabled />
            </Campo>
            <Campo label="Nombre verificador">
              <Input className="h-11" value={form.firmas.verifica.nombre} readOnly disabled />
            </Campo>
            <Campo label="Cédula">
              <Input className="h-11" value={form.firmas.verifica.cedula} readOnly disabled />
            </Campo>
          </div>
          <FirmaPad
            key={`verifica-${form.id}`}
            label="Firma verifica"
            valor={form.firmas.verifica.firma}
            onCambio={(firma) => setPersona('verifica', { firma: firma || ctx.firmaVerificaUrl })}
          />
        </Seccion>
      </fieldset>

      <p className="text-center text-xs text-muted-foreground">
        Quedará registrado a nombre de <b>{ctx.nombre || ctx.email}</b>
        {ctx.email && ctx.nombre ? ` (${ctx.email})` : ''}.
      </p>

      {/* --------- BARRA DE GUARDADO (fija abajo en el celular) --------- */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:left-64">
        <div className="mx-auto max-w-3xl space-y-2">
          {error && !guardando ? (
            <div className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span className="flex-1">{error}</span>
              <button type="button" aria-label="Cerrar" onClick={() => setError(null)}>
                <X className="size-4" />
              </button>
            </div>
          ) : null}
          <Button
            type="button"
            size="lg"
            className="h-12 w-full text-base"
            disabled={guardando || salidaSinIngreso || ctx.vistaPrevia}
            onClick={() => void guardar()}
          >
            {guardando ? (
              <>
                <Loader2 className="animate-spin" /> {progreso || 'Guardando formulario…'}
              </>
            ) : ctx.vistaPrevia ? (
              'Vista previa: no se guarda'
            ) : salidaSinIngreso ? (
              'Selecciona un ingreso'
            ) : (
              `Guardar ${esIngreso ? 'ingreso' : 'salida'}`
            )}
          </Button>
        </div>
      </div>
    </div>
  )
}

/* --------- PERSONAS DE ENTREGA / RECIBE --------- */

function PersonaLogistica({
  persona,
  manual,
  onManual,
  onCambio,
}: {
  persona: FirmaPersona
  manual: boolean
  onManual: (m: boolean) => void
  onCambio: (c: Partial<FirmaPersona>) => void
}) {
  const conocida = LOGISTICA_PERSONAS.find((p) => p.nombre === persona.nombre)
  const valor = manual || (persona.nombre && !conocida) ? '__manual__' : conocida?.nombre || ''
  return (
    <>
      <Campo label="Empresa">
        <Input className="h-11" value={persona.empresa || EMPRESA_VERIFICA} readOnly disabled />
      </Campo>
      <Campo label="Responsable logística">
        <Selector
          value={valor}
          placeholder="Selecciona un nombre"
          onChange={(v) => {
            if (v === '__manual__') {
              onManual(true)
              onCambio({ empresa: EMPRESA_VERIFICA, nombre: '', cedula: '' })
              return
            }
            const p = LOGISTICA_PERSONAS.find((x) => x.nombre === v)
            onManual(false)
            if (p) onCambio({ empresa: EMPRESA_VERIFICA, nombre: p.nombre, cedula: p.cedula })
          }}
          opciones={[
            ...LOGISTICA_PERSONAS.map((p) => p.nombre),
            { valor: '__manual__', label: 'Otro (ingresar manualmente)' },
          ]}
        />
      </Campo>
      {valor === '__manual__' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Nombre">
            <input className={CLASE_CAMPO} placeholder="Nombre completo" value={persona.nombre} onChange={(e) => onCambio({ nombre: e.target.value })} />
          </Campo>
          <Campo label="Cédula">
            <input className={CLASE_CAMPO} inputMode="numeric" placeholder="Cédula" value={persona.cedula} onChange={(e) => onCambio({ cedula: e.target.value })} />
          </Campo>
        </div>
      ) : (
        <Campo label="Cédula">
          <Input className="h-11" value={persona.cedula} readOnly disabled />
        </Campo>
      )}
    </>
  )
}

function PersonaTransportador({
  persona,
  etiquetaEmpresa,
  etiquetaNombre,
  onCambio,
}: {
  persona: FirmaPersona
  etiquetaEmpresa: string
  etiquetaNombre: string
  onCambio: (c: Partial<FirmaPersona>) => void
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Campo label={etiquetaEmpresa}>
        <input className={CLASE_CAMPO} placeholder="Empresa" value={persona.empresa} onChange={(e) => onCambio({ empresa: e.target.value })} />
      </Campo>
      <Campo label={etiquetaNombre}>
        <input className={CLASE_CAMPO} placeholder="Nombre" value={persona.nombre} onChange={(e) => onCambio({ nombre: e.target.value })} />
      </Campo>
      <Campo label="Cédula / documento de identidad">
        <input className={CLASE_CAMPO} inputMode="numeric" placeholder="Cédula" value={persona.cedula} onChange={(e) => onCambio({ cedula: e.target.value })} />
      </Campo>
    </div>
  )
}
