'use client'

import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, ClipboardList, Loader2, LogIn, LogOut, MapPin, RefreshCw, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { pedirCopias } from '@/lib/vehiculos/copias-cliente'
import {
  listarIngresosAbiertos,
  type ContextoVehiculos,
  type IngresoAbierto,
  type ResultadoCopias,
} from '@/lib/supabase/vehiculos-actions'
import { FormularioInspeccion, type Guardado } from '@/components/vehiculos/FormularioInspeccion'
import { Parqueadero } from '@/components/vehiculos/Parqueadero'
import { MisRegistros } from '@/components/vehiculos/MisRegistros'
import { SesionVehiculos } from '@/components/vehiculos/SesionVehiculos'

type Pestana = 'ingreso' | 'ubicacion' | 'salida' | 'mis'

const PESTANAS: { id: Pestana; label: string; icon: typeof LogIn }[] = [
  { id: 'ingreso', label: 'Ingreso', icon: LogIn },
  { id: 'ubicacion', label: 'Parqueadero', icon: MapPin },
  { id: 'salida', label: 'Salida', icon: LogOut },
  { id: 'mis', label: 'Mis registros', icon: ClipboardList },
]

type Envio = {
  id: string
  tipo: 'ingreso' | 'salida'
  numero: number
  chasis: string
  estado: 'enviando' | 'listo' | 'error'
  resultado?: ResultadoCopias
  error?: string
}

export function VehiculosApp({ ctx }: { ctx: ContextoVehiculos }) {
  return (
    <SesionVehiculos email={ctx.email} userId={ctx.userId} vistaPrevia={ctx.vistaPrevia}>
      <VehiculosContenido ctx={ctx} />
    </SesionVehiculos>
  )
}

function VehiculosContenido({ ctx }: { ctx: ContextoVehiculos }) {
  const [pestana, setPestana] = useState<Pestana>('ingreso')
  const [ingresos, setIngresos] = useState<IngresoAbierto[]>([])
  const [cargandoIngresos, setCargandoIngresos] = useState(true)
  const [errorIngresos, setErrorIngresos] = useState<string | null>(null)
  const [parqueaderoInicial, setParqueaderoInicial] = useState<string | null>(null)
  const [salidaBase, setSalidaBase] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [envio, setEnvio] = useState<Envio | null>(null)
  const [versionMis, setVersionMis] = useState(0)

  const recargarIngresos = useCallback(async () => {
    setCargandoIngresos(true)
    setErrorIngresos(null)
    const r = await listarIngresosAbiertos()
    if (r.ok) setIngresos(r.items)
    else setErrorIngresos(r.error)
    setCargandoIngresos(false)
    return r.ok ? r.items : null
  }, [])

  useEffect(() => {
    let activo = true
    listarIngresosAbiertos().then((r) => {
      if (!activo) return
      if (r.ok) setIngresos(r.items)
      else setErrorIngresos(r.error)
      setCargandoIngresos(false)
    })
    return () => {
      activo = false
    }
  }, [])

  // Al volver a la pestaña del navegador: otro dispositivo pudo registrar algo.
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === 'visible' && !ocupado) void recargarIngresos()
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => document.removeEventListener('visibilitychange', alVolver)
  }, [ocupado, recargarIngresos])

  const enviar = useCallback(async (base: Omit<Envio, 'estado' | 'resultado' | 'error'>, soloPdf = false) => {
    setEnvio({ ...base, estado: 'enviando' })
    // En un reintento no se repite la copia a Sheets si ya había quedado.
    const r = await pedirCopias(base.id, { soloPdf })
    if ('error' in r) {
      setEnvio({ ...base, estado: 'error', error: r.error })
      return
    }
    setEnvio({ ...base, estado: r.pdf.ok ? 'listo' : 'error', resultado: r })
    setVersionMis((v) => v + 1)
  }, [])

  const alGuardar = useCallback(
    async (g: Guardado) => {
      toast.success(`Formulario de ${g.tipo} No. ${g.numero} guardado.`)
      void enviar({ id: g.id, tipo: g.tipo, numero: g.numero, chasis: g.chasis })
      setVersionMis((v) => v + 1)
      await recargarIngresos()
      if (g.tipo === 'ingreso') {
        // Igual que la app: después del ingreso se pasa a registrar el parqueadero.
        setParqueaderoInicial(g.id)
        setPestana('ubicacion')
      } else {
        setSalidaBase(null)
      }
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    [enviar, recargarIngresos]
  )

  const cambiar = (p: Pestana) => {
    if (ocupado) {
      toast.error('Espera a que termine de guardar.')
      return
    }
    if (p !== 'salida') setSalidaBase(null)
    setPestana(p)
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold sm:text-2xl">Ingreso / salida de vehículos</h1>
        <p className="text-sm text-muted-foreground">
          Registrando como <b className="text-foreground">{ctx.nombre || ctx.email}</b>
          {ctx.esPrueba ? <span className="ml-2 rounded bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-800">PRUEBA</span> : null}
        </p>
      </div>

      {/* Pestañas: fijas arriba al hacer scroll en el celular */}
      <div className="sticky top-0 z-20 -mx-3 bg-background/95 px-3 py-2 backdrop-blur md:-mx-6 md:px-6">
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-muted p-1">
          {PESTANAS.map((p) => {
            const Icon = p.icon
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => cambiar(p.id)}
                className={cn(
                  'flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-[11px] font-medium leading-tight transition-colors sm:flex-row sm:gap-1.5 sm:text-sm',
                  pestana === p.id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
                )}
              >
                <Icon className="size-4" />
                {p.label}
              </button>
            )
          })}
        </div>
      </div>

      {envio ? <AvisoEnvio envio={envio} onReintentar={() => void enviar(envio, envio.resultado?.sheets.ok === true)} onCerrar={() => setEnvio(null)} /> : null}

      {errorIngresos ? (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          <span>No se pudieron cargar los vehículos: {errorIngresos}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void recargarIngresos()}>
            <RefreshCw /> Reintentar
          </Button>
        </div>
      ) : null}

      {pestana === 'ingreso' || pestana === 'salida' ? (
        <FormularioInspeccion
          key={pestana}
          ctx={ctx}
          modo={pestana}
          ingresos={ingresos}
          cargandoIngresos={cargandoIngresos}
          baseIngresoId={pestana === 'salida' ? salidaBase : null}
          onGuardado={alGuardar}
          onOcupado={setOcupado}
        />
      ) : pestana === 'ubicacion' ? (
        <Parqueadero
          ctx={ctx}
          ingresos={ingresos}
          cargando={cargandoIngresos}
          inicialIngresoId={parqueaderoInicial}
          onOcupado={setOcupado}
          onGuardado={(r) => {
            setIngresos((lista) =>
              lista.map((i) =>
                i.id === r.ingresoId
                  ? { ...i, ubicacion: { id: r.id, bodega: r.bodega, texto: r.ubicacion, detalle: r.detalle || null, fecha: new Date().toISOString() } }
                  : i
              )
            )
            setVersionMis((v) => v + 1)
          }}
          onContinuarSalida={(id) => {
            setSalidaBase(id)
            setParqueaderoInicial(null)
            setPestana('salida')
          }}
        />
      ) : (
        <MisRegistros ctx={ctx} version={versionMis} />
      )}
    </div>
  )
}

function AvisoEnvio({ envio, onReintentar, onCerrar }: { envio: Envio; onReintentar: () => void; onCerrar: () => void }) {
  const r = envio.resultado
  return (
    <div
      className={cn(
        'rounded-xl border p-3 text-sm',
        envio.estado === 'error' ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-emerald-300 bg-emerald-50 text-emerald-900'
      )}
    >
      <div className="flex items-start gap-2">
        {envio.estado === 'enviando' ? (
          <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" />
        ) : envio.estado === 'listo' ? (
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
        ) : (
          <XCircle className="mt-0.5 size-4 shrink-0" />
        )}
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="font-semibold">
            {envio.tipo === 'ingreso' ? 'Ingreso' : 'Salida'} No. {envio.numero} guardado{envio.chasis ? ` · ${envio.chasis}` : ''}
          </p>
          {envio.estado === 'enviando' ? (
            <p>Enviando el PDF por correo… puedes seguir trabajando.</p>
          ) : envio.error ? (
            <p>El formulario quedó guardado, pero no se pudo enviar el PDF: {envio.error}</p>
          ) : r ? (
            <>
              <p>
                {r.pdf.ok
                  ? `PDF enviado a ${r.pdf.destinatarios.join(', ')}.`
                  : `El formulario quedó guardado, pero el PDF no se envió: ${r.pdf.motivo || 'error desconocido'}.`}
              </p>
              {!r.sheets.ok ? <p className="text-xs opacity-80">Google Sheets no confirmó la copia ({r.sheets.motivo}).</p> : null}
            </>
          ) : null}
        </div>
        {envio.estado !== 'enviando' ? (
          <button type="button" className="text-xs font-medium underline" onClick={onCerrar}>
            Cerrar
          </button>
        ) : null}
      </div>
      {envio.estado === 'error' ? (
        <Button type="button" variant="outline" size="sm" className="mt-2" onClick={onReintentar}>
          <RefreshCw /> Reintentar envío del PDF
        </Button>
      ) : null}
    </div>
  )
}
