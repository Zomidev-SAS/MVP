/**
 * Clasificación y registro de proveedores según el Procedimiento de Compras y Almacén v8
 * (numerales 7.2 a 7.5) y el formato Registro de Proveedores y Contratistas FACP-01.
 */

export type TipoProveedor = 'A' | 'B' | 'C'

export const TIPOS_PROVEEDOR: Array<{ valor: TipoProveedor; etiqueta: string; detalle: string }> = [
  {
    valor: 'A',
    etiqueta: 'A · Crítico',
    detalle: 'Materia prima o servicio crítico. Va en el listado, se evalúa y se reevalúa cada año. Selección con 3 cotizaciones.',
  },
  {
    valor: 'B',
    etiqueta: 'B · Ocasional',
    detalle: 'Bien o servicio crítico comprado por una eventualidad, con justificación y autorización. Selección con 3 cotizaciones; no se reevalúa si se le compra dos veces o menos en el semestre.',
  },
  {
    valor: 'C',
    etiqueta: 'C · No crítico',
    detalle: 'Papelería, aseo, cafetería, arreglos y mantenimiento de oficina. Va en el listado sin evaluación ni reevaluación; basta con 2 cotizaciones.',
  },
]

export function etiquetaTipo(tipo: TipoProveedor | null | undefined): string {
  return TIPOS_PROVEEDOR.find((t) => t.valor === tipo)?.etiqueta ?? 'Sin clasificar'
}

/** Cotizaciones mínimas para seleccionar un proveedor de ese tipo (numeral 7.5). */
export function cotizacionesMinimas(tipo: TipoProveedor | null | undefined): number {
  return tipo === 'C' ? 2 : 3
}

/** Los proveedores tipo C no se evalúan ni se reevalúan. */
export function seEvalua(tipo: TipoProveedor | null | undefined): boolean {
  return tipo !== 'C'
}

export type ClaveDocumento = 'rut' | 'camara' | 'bancaria' | 'cedula'

export const DOCUMENTOS: Array<{ clave: ClaveDocumento; etiqueta: string }> = [
  { clave: 'rut', etiqueta: 'RUT actualizado' },
  { clave: 'camara', etiqueta: 'Cámara de comercio (máx. 30 días)' },
  { clave: 'bancaria', etiqueta: 'Certificación bancaria' },
  { clave: 'cedula', etiqueta: 'Cédula (o del representante legal)' },
]

/** Un documento subido (bucket proveedores-documentos, migración 085). */
export interface DocumentoArchivo {
  path: string
  nombre: string
  subido_at: string
  subido_por?: string | null
}

export type DocumentosProveedor = Partial<Record<ClaveDocumento, DocumentoArchivo>>

export type TipoPersona = 'natural' | 'juridica'

/** Documentos que exige el registro según el tipo de persona. */
export function documentosRequeridos(tipoPersona: TipoPersona | null | undefined): ClaveDocumento[] {
  return tipoPersona === 'natural' ? ['rut', 'cedula', 'bancaria'] : ['camara', 'cedula', 'bancaria', 'rut']
}

export interface EstadoDocumentos {
  faltantes: string[]
  avisos: string[]
}

function esArchivo(valor: unknown): valor is DocumentoArchivo {
  return typeof valor === 'object' && valor !== null && typeof (valor as DocumentoArchivo).path === 'string'
}

/**
 * Qué archivos faltan del registro. La cámara de comercio debe tener máximo 30 días al registrar o
 * actualizar: si se subió hace más de 30 días, se avisa para pedir una nueva en la próxima actualización.
 */
export function estadoDocumentos(
  tipoPersona: TipoPersona | null | undefined,
  documentos: DocumentosProveedor | Record<string, unknown> | null | undefined,
  hoy: Date = new Date()
): EstadoDocumentos {
  const docs = (documentos ?? {}) as Record<string, unknown>
  const faltantes = documentosRequeridos(tipoPersona)
    .filter((clave) => !esArchivo(docs[clave]))
    .map((clave) => DOCUMENTOS.find((d) => d.clave === clave)!.etiqueta)
  const avisos: string[] = []
  const camara = docs.camara
  if (esArchivo(camara)) {
    const dias = Math.floor((hoy.getTime() - new Date(camara.subido_at).getTime()) / 86_400_000)
    if (dias > 30) avisos.push(`La cámara de comercio se subió hace ${dias} días (pedir una nueva al actualizar)`)
  }
  return { faltantes, avisos }
}

export function documentoSubido(
  documentos: DocumentosProveedor | Record<string, unknown> | null | undefined,
  clave: ClaveDocumento
): DocumentoArchivo | null {
  const valor = (documentos as Record<string, unknown> | null | undefined)?.[clave]
  return esArchivo(valor) ? valor : null
}
