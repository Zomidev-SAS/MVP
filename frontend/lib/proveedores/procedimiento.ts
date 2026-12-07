/**
 * Reglas del Procedimiento de Compras y Almacén v8 (sept. 2026) para seleccionar y reevaluar
 * proveedores (numerales 7.5 y 7.6, formato FACP-02). Los umbrales se pueden cambiar en
 * Configuración (solo supervisor); estos son los del procedimiento.
 */

export interface ConfigProcedimiento {
  /** Selección: desde este puntaje se aprueba y se incluye en el listado de proveedores. */
  seleccionAprobado: number
  /** Selección: desde este puntaje se aprueba como contingencia (no entra al listado). */
  seleccionContingencia: number
  /** Reevaluación: desde cuántos puntos es Excelente, Bueno y Regular (menos es Deficiente). */
  reevExcelente: number
  reevBueno: number
  reevRegular: number
}

export const CONFIG_PROCEDIMIENTO_DEFAULT: ConfigProcedimiento = {
  seleccionAprobado: 70,
  seleccionContingencia: 40,
  reevExcelente: 90,
  reevBueno: 79,
  reevRegular: 50,
}

// ---------------------------------------------------------------- selección (7.5)

export type ResultadoSeleccion = 'aprobado' | 'contingencia' | 'no_aprobado' | 'rechazado'

export const ETIQUETA_RESULTADO_SELECCION: Record<ResultadoSeleccion, string> = {
  aprobado: 'Aprobado · entra al listado',
  contingencia: 'Aprobado como contingencia',
  no_aprobado: 'No aprobado',
  rechazado: 'Rechazado por antecedentes',
}

export function resultadoSeleccion(
  puntaje: number | null,
  conAntecedentes: boolean,
  config: ConfigProcedimiento
): ResultadoSeleccion | null {
  if (conAntecedentes) return 'rechazado'
  if (puntaje == null) return null
  if (puntaje >= config.seleccionAprobado) return 'aprobado'
  if (puntaje >= config.seleccionContingencia) return 'contingencia'
  return 'no_aprobado'
}

// ---------------------------------------------------------------- reevaluación (7.6, FACP-02)

export interface CriterioFacp02 {
  clave: string
  factor: string
  texto: string
}

/** Los 10 parámetros del formato, cada uno de 1 a 10 puntos (total 100). */
export const CRITERIOS_FACP02: CriterioFacp02[] = [
  { clave: 'atencion_compras', factor: 'Compras', texto: 'La atención del proveedor para atender las compras es adecuada' },
  { clave: 'disponibilidad', factor: 'Compras', texto: 'Disponibilidad para entregar el bien o servicio cuando se solicita' },
  { clave: 'respuesta_cotizaciones', factor: 'Compras', texto: 'Tiempo de respuesta (cotizaciones y facturas)' },
  { clave: 'conocimiento', factor: 'Compras', texto: 'Conocimiento del producto o servicio ofrecido (asesoría)' },
  { clave: 'atencion_entrega', factor: 'Concepto técnico', texto: 'La atención para la entrega del producto o servicio es adecuada' },
  { clave: 'especificaciones', factor: 'Concepto técnico', texto: 'Cumplió con las especificaciones de compra solicitadas' },
  { clave: 'posventa', factor: 'Concepto técnico', texto: 'Tiempo de respuesta en el servicio posventa' },
  { clave: 'precio', factor: 'Desempeño contractual', texto: 'Cumplimiento de acuerdos contractuales: precio' },
  { clave: 'cantidades', factor: 'Desempeño contractual', texto: 'Cumplimiento de acuerdos contractuales: cantidades' },
  { clave: 'tiempos', factor: 'Desempeño contractual', texto: 'Cumplimiento de acuerdos contractuales: tiempos de entrega' },
]

export type Clasificacion = 'excelente' | 'bueno' | 'regular' | 'deficiente'

export const ETIQUETA_CLASIFICACION: Record<Clasificacion, string> = {
  excelente: 'Excelente',
  bueno: 'Bueno',
  regular: 'Regular',
  deficiente: 'Deficiente',
}

/** Acción a seguir según la clasificación (tabla de análisis del procedimiento). */
export const ACCION_CLASIFICACION: Record<Clasificacion, string> = {
  excelente: 'Continúa como proveedor seleccionado.',
  bueno: 'Informar al proveedor los aspectos a mejorar.',
  regular:
    'Solicitar al proveedor acciones de mejora. Si reincide en este resultado, se determinan con él las acciones.',
  deficiente:
    'Solicitar al proveedor acciones de mejora. Si reincide, se retira del directorio de proveedores activos.',
}

export function clasificar(puntos: number, config: ConfigProcedimiento): Clasificacion {
  if (puntos >= config.reevExcelente) return 'excelente'
  if (puntos >= config.reevBueno) return 'bueno'
  if (puntos >= config.reevRegular) return 'regular'
  return 'deficiente'
}

/** Suma de los 10 criterios; null si falta alguno. */
export function totalFacp02(puntajes: Record<string, number | null | undefined>): number | null {
  let total = 0
  for (const c of CRITERIOS_FACP02) {
    const v = puntajes[c.clave]
    if (v == null || !Number.isFinite(v)) return null
    total += v
  }
  return total
}
