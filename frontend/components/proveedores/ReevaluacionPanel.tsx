'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Download } from 'lucide-react'
import { toast } from 'sonner'
import { AvisoMigracion } from '@/components/proveedores/AvisoMigracion'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { analisisDesempeno, type ProveedorExportable } from '@/lib/export/proveedor-desempeno'
import {
  descargarCsvReevaluacion,
  descargarPdfReevaluacion,
} from '@/lib/export/proveedor-reevaluacion'
import type { ConfigDesempeno } from '@/lib/proveedores/desempeno'
import { formatearFechaCorta, fechaDeTimestamp } from '@/lib/proveedores/fechas'
import {
  CLASE_PUNTO_NIVEL,
  formatearEntero,
  formatearPorcentaje,
  nivelCumplimiento,
} from '@/lib/proveedores/formato'
import type { FilaHistorial } from '@/lib/proveedores/historial'
import {
  aniosDisponibles,
  calcularReevaluacion,
  filasDelAnio,
} from '@/lib/proveedores/reevaluacion'
import { guardarReevaluacion } from '@/lib/supabase/proveedor-reevaluacion-actions'
import { MIGRACION_PENDIENTE } from '@/lib/types/proveedor'
import {
  ETIQUETA_RESULTADO,
  RESULTADOS_REEVALUACION,
  type Reevaluacion,
  type ResultadoReevaluacion,
} from '@/lib/types/proveedor-reevaluacion'
import { cn } from '@/lib/utils'
import {
  ACCION_CLASIFICACION,
  CRITERIOS_FACP02,
  ETIQUETA_CLASIFICACION,
  clasificar,
  totalFacp02,
  type ConfigProcedimiento,
} from '@/lib/proveedores/procedimiento'
import type { ResumenReevaluacion } from '@/lib/proveedores/reevaluacion'

type Criterios = Record<string, number | null>

/**
 * Puntajes iniciales del formato: los guardados; si no hay, se sugieren desde el control de
 * compras del año (especificaciones ← calidad, cantidades ← cantidad, tiempos ← tiempo).
 */
function criteriosIniciales(registro: Reevaluacion | undefined | null, calculo: ResumenReevaluacion): Criterios {
  const guardados = registro?.detalle?.criterios
  const base: Criterios = Object.fromEntries(CRITERIOS_FACP02.map((c) => [c.clave, guardados?.[c.clave] ?? null]))
  if (guardados) return base
  const sugerir = (valor: number | null) => (valor == null ? null : Math.min(10, Math.max(1, Math.round(valor / 10))))
  return {
    ...base,
    especificaciones: sugerir(calculo.promedios.calidad),
    cantidades: sugerir(calculo.promedios.cantidad),
    tiempos: sugerir(calculo.promedios.tiempo),
  }
}

const SELECT_CLASS =
  'flex h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30'

const DIVISIONES = [
  { clave: 'calidad', etiqueta: 'Calidad' },
  { clave: 'devoluciones', etiqueta: 'Devoluciones' },
  { clave: 'cantidad', etiqueta: 'Cantidad' },
  { clave: 'tiempo', etiqueta: 'Tiempo' },
] as const

interface ReevaluacionPanelProps {
  filas: FilaHistorial[]
  config: ConfigDesempeno
  proveedorId: number
  proveedor: ProveedorExportable
  reevaluaciones: Reevaluacion[]
  error?: string
  configProcedimiento: ConfigProcedimiento
}

function anioInicial(filas: FilaHistorial[], config: ConfigDesempeno, anioActual: number): number {
  const anios = aniosDisponibles(filas, anioActual)
  return anios.find((a) => calcularReevaluacion(filas, a, config).porcentaje != null) ?? anioActual
}

export function ReevaluacionPanel({
  filas,
  config,
  proveedorId,
  proveedor,
  reevaluaciones,
  error,
  configProcedimiento,
}: ReevaluacionPanelProps) {
  const router = useRouter()
  const anioActual = new Date().getFullYear()
  const [anio, setAnio] = useState(() => anioInicial(filas, config, anioActual))
  const existenteInicial = reevaluaciones.find((r) => r.anio === anio)
  const [resultado, setResultado] = useState<ResultadoReevaluacion>(
    existenteInicial?.resultado ?? 'continuar'
  )
  const [motivo, setMotivo] = useState(existenteInicial?.motivo ?? '')
  const [guardando, setGuardando] = useState(false)
  const [criterios, setCriterios] = useState<Criterios>(() =>
    criteriosIniciales(existenteInicial, calcularReevaluacion(filas, anio, config))
  )

  const anios = useMemo(
    () =>
      [...new Set([...aniosDisponibles(filas, anioActual), ...reevaluaciones.map((r) => r.anio)])].sort(
        (a, b) => b - a
      ),
    [filas, anioActual, reevaluaciones]
  )
  const ordenesDelAnio = useMemo(() => filasDelAnio(filas, anio), [filas, anio])
  const calculo = useMemo(() => calcularReevaluacion(filas, anio, config), [filas, anio, config])
  const analisis = useMemo(
    () => analisisDesempeno(calculo, ordenesDelAnio, config),
    [calculo, ordenesDelAnio, config]
  )
  const existente = reevaluaciones.find((r) => r.anio === anio) ?? null
  const totalPuntos = totalFacp02(criterios)
  const clasificacion = totalPuntos == null ? null : clasificar(totalPuntos, configProcedimiento)
  const exigeMotivo =
    resultado === 'no_continuar' || clasificacion === 'regular' || clasificacion === 'deficiente'
  const esTipoC = proveedor.tipo === 'C'
  const sinMigracion = error === MIGRACION_PENDIENTE

  function cambiarAnio(siguiente: number) {
    setAnio(siguiente)
    const registro = reevaluaciones.find((r) => r.anio === siguiente)
    setResultado(registro?.resultado ?? 'continuar')
    setMotivo(registro?.motivo ?? '')
    setCriterios(criteriosIniciales(registro, calcularReevaluacion(filas, siguiente, config)))
  }

  async function guardar() {
    if (totalPuntos == null) {
      toast.error('Califica los 10 criterios del formato (de 1 a 10).')
      return
    }
    if (exigeMotivo && !motivo.trim()) {
      toast.error('Escribe las observaciones y el plan de acción.')
      return
    }
    setGuardando(true)
    const respuesta = await guardarReevaluacion(proveedorId, {
      anio,
      resultado,
      motivo,
      criterios: criterios as Record<string, number>,
    })
    setGuardando(false)
    if (respuesta.ok) {
      toast.success(`Reevaluación ${anio} guardada.`)
      router.refresh()
    } else {
      toast.error(respuesta.error)
    }
  }

  return (
    <div className="space-y-5">
      {sinMigracion && <AvisoMigracion migracion="082_proveedor_reevaluaciones.sql" />}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <select
          value={anio}
          onChange={(e) => cambiarAnio(Number(e.target.value))}
          aria-label="Año a reevaluar"
          className={SELECT_CLASS}
        >
          {anios.map((a) => (
            <option key={a} value={a}>
              Año {a}
            </option>
          ))}
        </select>
        <p className="text-sm text-muted-foreground">
          {existente
            ? `Reevaluado: ${ETIQUETA_RESULTADO[existente.resultado].toLowerCase()} · ${existente.creado_por_nombre ?? 'sin nombre'}, ${formatearFechaCorta(fechaDeTimestamp(existente.updated_at))}`
            : `Sin reevaluación registrada para ${anio}.`}
        </p>
      </div>

      <section aria-label={`Análisis ${anio}`} className="rounded-md border">
        <div className="grid gap-6 p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Cumplimiento {anio}</p>
            <p className="flex items-center gap-2 text-4xl font-semibold tabular-nums">
              {calculo.porcentaje != null && (
                <span
                  aria-hidden="true"
                  className={cn(
                    'h-3 w-3 rounded-full',
                    CLASE_PUNTO_NIVEL[nivelCumplimiento(calculo.porcentaje, config.umbral)]
                  )}
                />
              )}
              {calculo.porcentaje == null ? '—' : formatearPorcentaje(calculo.porcentaje)}
            </p>
            <p className="text-sm text-muted-foreground">
              {calculo.superaUmbral == null
                ? 'No hay órdenes finalizadas en este año.'
                : calculo.superaUmbral
                  ? `Aprueba: está sobre el ${formatearPorcentaje(config.umbral)}.`
                  : `No alcanza el ${formatearPorcentaje(config.umbral)} requerido.`}
            </p>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 pt-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Órdenes calificadas</dt>
                <dd className="tabular-nums">
                  {formatearEntero(calculo.calificadas)} de {formatearEntero(calculo.total)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Entregas con retraso</dt>
                <dd className="tabular-nums">{formatearEntero(calculo.conRetraso)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Devoluciones</dt>
                <dd className="tabular-nums">{formatearEntero(calculo.devoluciones)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Retraso promedio</dt>
                <dd className="tabular-nums">
                  {calculo.diasRetrasoPromedio == null
                    ? '—'
                    : `${calculo.diasRetrasoPromedio.toLocaleString('es-CO')} días`}
                </dd>
              </div>
            </dl>
          </div>

          <div className="space-y-3">
            <ul className="space-y-2.5" aria-label="Cumplimiento por división">
              {DIVISIONES.map((division) => {
                const valor = calculo.promedios[division.clave]
                return (
                  <li key={division.clave} className="grid grid-cols-[6.5rem_1fr_4.5rem] items-center gap-3 text-sm">
                    <span>{division.etiqueta}</span>
                    <span className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                      <span
                        className="block h-full rounded-full bg-primary"
                        style={{ width: `${valor ?? 0}%` }}
                      />
                    </span>
                    <span className="text-right tabular-nums text-muted-foreground">
                      {valor == null ? 'No aplica' : formatearPorcentaje(valor)}
                    </span>
                  </li>
                )
              })}
            </ul>
            <div className="space-y-1.5 border-t pt-3 text-sm">
              {analisis.map((linea) => (
                <p key={linea}>{linea}</p>
              ))}
            </div>
          </div>
        </div>
      </section>

      {esTipoC && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm">
          Proveedor tipo C (no crítico): según el procedimiento no se evalúa ni se reevalúa.
        </p>
      )}

      <section aria-labelledby="titulo-facp02" className="space-y-3">
        <div>
          <h2 id="titulo-facp02" className="text-base font-semibold">
            Evaluación {anio} · formato FACP-02
          </h2>
          <p className="text-sm text-muted-foreground">
            Califica cada criterio de 1 a 10 (total 100). Especificaciones, cantidades y tiempos se sugieren desde el
            control de compras del año; puedes cambiarlos.
          </p>
        </div>
        <div className="overflow-x-auto rounded-md border">
          <Table className="min-w-[560px]">
            <TableHeader>
              <TableRow>
                <TableHead className="w-44">Factor</TableHead>
                <TableHead>Parámetro</TableHead>
                <TableHead className="w-28 text-right">Puntaje (1 a 10)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {CRITERIOS_FACP02.map((c, i) => (
                <TableRow key={c.clave}>
                  <TableCell className="text-muted-foreground">
                    {i === 0 || CRITERIOS_FACP02[i - 1].factor !== c.factor ? c.factor : ''}
                  </TableCell>
                  <TableCell className="whitespace-normal">{c.texto}</TableCell>
                  <TableCell className="text-right">
                    <select
                      aria-label={c.texto}
                      className={cn(SELECT_CLASS, 'ml-auto w-20')}
                      value={criterios[c.clave] ?? ''}
                      disabled={esTipoC}
                      onChange={(e) =>
                        setCriterios((actual) => ({
                          ...actual,
                          [c.clave]: e.target.value === '' ? null : Number(e.target.value),
                        }))
                      }
                    >
                      <option value="">—</option>
                      {Array.from({ length: 10 }, (_, k) => 10 - k).map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
          <p className="text-2xl font-semibold tabular-nums">
            {totalPuntos ?? '—'}
            <span className="text-base font-normal text-muted-foreground"> / 100</span>
          </p>
          {clasificacion && (
            <p className={cn('text-sm font-medium', clasificacion === 'deficiente' && 'text-destructive')}>
              {ETIQUETA_CLASIFICACION[clasificacion]} · {ACCION_CLASIFICACION[clasificacion]}
            </p>
          )}
          {!clasificacion && (
            <p className="text-sm text-muted-foreground">Faltan criterios por calificar.</p>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Excelente desde {configProcedimiento.reevExcelente} · Bueno desde {configProcedimiento.reevBueno} · Regular
          desde {configProcedimiento.reevRegular} · Deficiente por debajo.
        </p>
      </section>

      <section aria-labelledby="titulo-decision" className="space-y-3">
        <h2 id="titulo-decision" className="text-base font-semibold">
          Decisión {anio}
        </h2>
        <fieldset className="flex flex-wrap gap-2" disabled={esTipoC}>
          <legend className="sr-only">¿Se continúa con el proveedor?</legend>
          {RESULTADOS_REEVALUACION.map((opcion) => (
            <label
              key={opcion}
              className={cn(
                'flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors',
                'has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50',
                resultado === opcion ? 'border-foreground bg-muted font-medium' : 'border-input hover:bg-muted'
              )}
            >
              <input
                type="radio"
                name="resultado-reevaluacion"
                value={opcion}
                checked={resultado === opcion}
                onChange={() => setResultado(opcion)}
                className="h-4 w-4"
              />
              {ETIQUETA_RESULTADO[opcion]}
            </label>
          ))}
        </fieldset>

        <div className="max-w-2xl space-y-1.5">
          <Label htmlFor="motivo-reevaluacion">
            Observaciones y plan de acción {exigeMotivo ? '(obligatorio)' : '(opcional)'}
          </Label>
          <Textarea
            id="motivo-reevaluacion"
            rows={3}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            disabled={esTipoC}
            placeholder={
              resultado === 'no_continuar'
                ? 'Por qué no se sigue con este proveedor: incumplimientos, calidad, tiempos...'
                : 'Comentarios de la evaluación'
            }
            aria-describedby="ayuda-motivo"
          />
          <p id="ayuda-motivo" className="text-xs text-muted-foreground">
            Es obligatorio si no se continúa o si la clasificación es Regular o Deficiente. Se le envía al proveedor
            con el resultado.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={guardar}
            disabled={guardando || esTipoC || sinMigracion}
          >
            {guardando ? 'Guardando...' : existente ? 'Actualizar reevaluación' : 'Guardar reevaluación'}
          </Button>
          <Button
            variant="outline"
            disabled={!existente}
            onClick={() => existente && descargarCsvReevaluacion(proveedor, existente, ordenesDelAnio)}
          >
            <Download aria-hidden="true" />
            Constancia CSV
          </Button>
          <Button
            variant="outline"
            disabled={!existente}
            onClick={() => existente && descargarPdfReevaluacion(proveedor, existente, ordenesDelAnio)}
          >
            <Download aria-hidden="true" />
            Constancia PDF
          </Button>
          {!existente && (
            <p className="text-xs text-muted-foreground">La constancia se descarga después de guardar.</p>
          )}
        </div>
      </section>

      {reevaluaciones.length > 0 && (
        <section aria-labelledby="titulo-anteriores" className="space-y-2">
          <h2 id="titulo-anteriores" className="text-base font-semibold">
            Reevaluaciones registradas
          </h2>
          <div className="overflow-x-auto rounded-md border">
            <Table className="min-w-[560px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Año</TableHead>
                  <TableHead className="text-right">Puntaje</TableHead>
                  <TableHead>Clasificación</TableHead>
                  <TableHead>Decisión</TableHead>
                  <TableHead>Registrada por</TableHead>
                  <TableHead>Fecha</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {reevaluaciones.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="tabular-nums font-medium">{r.anio}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.detalle?.criterios ? `${r.porcentaje} / 100` : formatearPorcentaje(r.porcentaje)}
                    </TableCell>
                    <TableCell>
                      {r.detalle?.criterios ? ETIQUETA_CLASIFICACION[clasificar(r.porcentaje, configProcedimiento)] : '—'}
                    </TableCell>
                    <TableCell className={cn(r.resultado === 'no_continuar' && 'text-destructive')}>
                      {ETIQUETA_RESULTADO[r.resultado]}
                    </TableCell>
                    <TableCell>{r.creado_por_nombre ?? '—'}</TableCell>
                    <TableCell className="tabular-nums">
                      {formatearFechaCorta(fechaDeTimestamp(r.updated_at)) ?? '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      )}
    </div>
  )
}
