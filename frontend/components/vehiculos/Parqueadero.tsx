'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Loader2, MapPin, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  UBICACIONES_PARQUEADERO,
  bodegaDeRegistro,
  textoUbicacion,
  type FormularioVehiculo,
  type UbicacionParqueadero,
} from '@/lib/vehiculos/modelo'
import { idAleatorio } from '@/lib/vehiculos/media'
import {
  guardarFormularioVehiculo,
  obtenerIngreso,
  type ContextoVehiculos,
  type IngresoAbierto,
} from '@/lib/supabase/vehiculos-actions'
import { Campo, CLASE_CAMPO, Seccion } from '@/components/vehiculos/piezas'
import { EscanerVin } from '@/components/vehiculos/EscanerVin'
import { esErrorDeSesion, useSesionVehiculos } from '@/components/vehiculos/SesionVehiculos'

const firmasVacias = (): FormularioVehiculo['firmas'] => ({
  entrega: { empresa: '', nombre: '', cedula: '', firma: '' },
  recibe: { empresa: '', nombre: '', cedula: '', firma: '' },
  verifica: { empresa: '', nombre: '', cedula: '', firma: '' },
})

/** Registro intermedio: dónde quedó parqueado el vehículo (igual que UbicacionParqueadero.tsx de la app). */
export function Parqueadero({
  ctx,
  ingresos,
  cargando,
  inicialIngresoId,
  onGuardado,
  onContinuarSalida,
  onOcupado,
}: {
  ctx: ContextoVehiculos
  ingresos: IngresoAbierto[]
  cargando: boolean
  inicialIngresoId?: string | null
  onGuardado: (r: { id: string; numero: number; ubicacion: string; ingresoId: string; bodega: string; detalle: string }) => void
  onContinuarSalida: (ingresoId: string) => void
  onOcupado: (o: boolean) => void
}) {
  const [query, setQuery] = useState('')
  const [seleccionId, setSeleccionId] = useState<string | null>(null)
  const [bodega, setBodega] = useState<UbicacionParqueadero | null>(null)
  const [detalle, setDetalle] = useState('')
  const { asegurarSesion, pedirInicio, haySesion } = useSesionVehiculos()
  const [guardando, setGuardando] = useState(false)
  // Mismo id en los reintentos del mismo registro: si el primer intento sí llegó, no se duplica.
  const idPendiente = useRef<{ clave: string; id: string } | null>(null)
  const [inicialAplicado, setInicialAplicado] = useState<string | null>(null)

  const seleccionado = useMemo(() => ingresos.find((i) => i.id === seleccionId) || null, [ingresos, seleccionId])

  const seleccionar = (item: IngresoAbierto) => {
    setSeleccionId(item.id)
    setQuery(item.chasis || String(item.numero))
    const previa = bodegaDeRegistro({ bodegaParqueadero: item.ubicacion?.bodega, ubicacionParqueadero: item.ubicacion?.texto })
    setBodega(previa)
    setDetalle(item.ubicacion?.detalle ?? (previa ? '' : item.ubicacion?.texto || ''))
  }

  // Al llegar desde un ingreso recién guardado, se selecciona solo (cuando aparece en la lista).
  if (inicialIngresoId && inicialAplicado !== inicialIngresoId) {
    const item = ingresos.find((i) => i.id === inicialIngresoId)
    if (item) {
      setInicialAplicado(inicialIngresoId)
      seleccionar(item)
    }
  }

  useEffect(() => onOcupado(guardando), [guardando, onOcupado])

  const resultados = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q || seleccionado) return ingresos.slice(0, 20)
    return ingresos.filter((i) => i.chasis.toLowerCase().includes(q) || String(i.numero).includes(q)).slice(0, 25)
  }, [query, ingresos, seleccionado])

  const guardar = async (reintento = 0): Promise<void> => {
    if (!seleccionado) return void toast.error('Busca y selecciona primero un VIN de ingreso.')
    if (!bodega) return void toast.error('Selecciona en qué ubicación está el vehículo.')
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return void toast.error('Sin conexión a internet. Intenta cuando tengas señal.')
    }
    if (!(await asegurarSesion())) return void toast.error('Para guardar, vuelve a entrar con tu contraseña.')
    let reintentar = false
    setGuardando(true)
    try {
      const r = await obtenerIngreso(seleccionado.id)
      if (!r.ok) throw new Error(r.error)
      const detalleLimpio = detalle.trim()
      const ubicacion = textoUbicacion(bodega, detalleLimpio)
      const clave = `${seleccionado.id}|${ubicacion}`
      if (idPendiente.current?.clave !== clave) idPendiente.current = { clave, id: idAleatorio() }
      const ingreso: FormularioVehiculo = { ...r.form }
      delete ingreso.registradoPor
      delete ingreso.origen
      delete ingreso.registradoEn
      const registro: FormularioVehiculo = {
        ...ingreso,
        id: idPendiente.current.id,
        esPrueba: ctx.esPrueba,
        tipoFormulario: 'ubicacion',
        ingresoId: seleccionado.id,
        ubicacionParqueadero: ubicacion,
        bodegaParqueadero: bodega,
        detalleUbicacion: detalleLimpio || undefined,
        fechaUbicacion: new Date().toISOString(),
        fotos: [],
        videos: [],
        croquisUrl: undefined,
        observaciones: '',
        firmas: firmasVacias(),
      }
      const g = await guardarFormularioVehiculo(registro)
      if (!g.ok) throw new Error(g.error)
      idPendiente.current = null
      toast.success(`Ubicación guardada: ${ubicacion}`)
      onGuardado({ id: g.id, numero: g.numero, ubicacion, ingresoId: seleccionado.id, bodega, detalle: detalleLimpio })
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'No fue posible guardar la ubicación. Intenta de nuevo.'
      // Sesión vencida a mitad del guardado: contraseña aquí mismo y se reintenta (mismo id, sin duplicar).
      const enLinea = typeof navigator === 'undefined' || navigator.onLine !== false
      if (reintento === 0 && (esErrorDeSesion(msg) || (enLinea && !(await haySesion())))) reintentar = await pedirInicio()
      if (!reintentar) toast.error(msg)
    } finally {
      setGuardando(false)
    }
    if (reintentar) setTimeout(() => void guardarRef.current(1), 0)
  }
  const guardarRef = useRef(guardar)
  useEffect(() => {
    guardarRef.current = guardar
  })

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">Parqueadero</p>
        <p className="text-lg font-semibold">Control de ubicación</p>
      </div>

      <Seccion
        titulo="Ubicación operativa"
        descripcion="Busca el VIN de ingreso, registra dónde está parqueado y continúa al formulario de salida."
      >
        <Campo label="Buscar por VIN o número de formulario" htmlFor="buscar-parq">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                id="buscar-parq"
                className={cn(CLASE_CAMPO, 'pl-9')}
                placeholder={cargando ? 'Cargando vehículos…' : 'VIN o número'}
                value={query}
                disabled={guardando}
                onChange={(e) => {
                  setQuery(e.target.value)
                  if (seleccionado) {
                    setSeleccionId(null)
                    setBodega(null)
                    setDetalle('')
                  }
                }}
              />
            </div>
            <EscanerVin
              onVin={(vin) => {
                setQuery(vin)
                setSeleccionId(null)
                const match = ingresos.filter((i) => i.chasis.toUpperCase().replace(/\s/g, '') === vin)
                if (match.length === 1) seleccionar(match[0])
              }}
            />
          </div>
        </Campo>

        {seleccionado ? (
          <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">
            <p className="font-semibold">
              No. {seleccionado.numero} · {seleccionado.chasis || 'Sin VIN'}
            </p>
            <p>{[seleccionado.marca, seleccionado.cliente].filter(Boolean).join(' · ') || 'Sin datos adicionales'}</p>
            <p className="mt-1 flex items-center gap-1">
              <MapPin className="size-3.5" />
              {seleccionado.ubicacion?.texto ? `Ubicación actual: ${seleccionado.ubicacion.texto}` : 'Sin ubicación registrada'}
            </p>
          </div>
        ) : (
          <div className="max-h-72 overflow-y-auto rounded-lg border border-border">
            {cargando ? (
              <p className="flex items-center gap-2 p-3 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Consultando vehículos…
              </p>
            ) : resultados.length ? (
              resultados.map((i) => (
                <button
                  key={i.id}
                  type="button"
                  className="block w-full border-b border-border px-3 py-2.5 text-left last:border-0 hover:bg-muted active:bg-muted"
                  onClick={() => seleccionar(i)}
                >
                  <p className="text-sm font-medium">
                    No. {i.numero} · {i.chasis || 'Sin VIN'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {i.ubicacion?.texto ? `Ubicación: ${i.ubicacion.texto}` : 'Sin ubicación'} · {i.fechaIngreso || ''}
                  </p>
                </button>
              ))
            ) : (
              <p className="p-3 text-sm text-muted-foreground">
                {ingresos.length ? 'No hay resultados.' : 'No hay vehículos ingresados pendientes de salida.'}
              </p>
            )}
          </div>
        )}
      </Seccion>

      <Seccion titulo="¿Dónde está el vehículo?">
        <fieldset disabled={!seleccionado || guardando} className="space-y-3 disabled:opacity-60">
          <div className="grid grid-cols-2 gap-2">
            {UBICACIONES_PARQUEADERO.map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setBodega(u)}
                className={cn(
                  'min-h-12 rounded-lg border px-3 text-sm font-medium',
                  bodega === u ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-background'
                )}
              >
                {u}
              </button>
            ))}
          </div>
          <Campo label="Detalle (opcional)" htmlFor="detalle" ayuda="Zona, puesto o cualquier referencia.">
            <input
              id="detalle"
              className={CLASE_CAMPO}
              placeholder="Ej. Zona B, puesto 14"
              value={detalle}
              onChange={(e) => setDetalle(e.target.value)}
            />
          </Campo>
        </fieldset>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button type="button" size="lg" className="h-12 text-base" disabled={!seleccionado || !bodega || guardando || ctx.vistaPrevia} onClick={() => void guardar()}>
            {guardando ? <Loader2 className="animate-spin" /> : <MapPin />} Guardar ubicación
          </Button>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-12 text-base"
            disabled={!seleccionado || guardando}
            onClick={() => {
              if (!seleccionado) return
              if (!seleccionado.ubicacion?.texto) {
                toast.error('Guarda la ubicación del vehículo antes de continuar al formulario de salida.')
                return
              }
              onContinuarSalida(seleccionado.id)
            }}
          >
            Continuar a salida <ArrowRight />
          </Button>
        </div>
      </Seccion>
    </div>
  )
}
