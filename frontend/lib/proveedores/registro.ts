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

export type TipoPersona = 'natural' | 'juridica'

/** Documentos que exige el registro según el tipo de persona. */
export function documentosRequeridos(tipoPersona: TipoPersona | null | undefined): ClaveDocumento[] {
  return tipoPersona === 'natural' ? ['rut', 'cedula', 'bancaria'] : ['camara', 'cedula', 'bancaria', 'rut']
}

export interface EstadoDocumentos {
  faltantes: string[]
  avisos: string[]
}

/**
 * Qué falta del registro. La cámara de comercio debe tener máximo 30 días al registrar o actualizar:
 * si la fecha guardada es más antigua, se avisa para pedir una nueva en la próxima actualización.
 */
export function estadoDocumentos(
  tipoPersona: TipoPersona | null | undefined,
  documentos: Partial<Record<ClaveDocumento, string>> | null | undefined,
  hoy: Date = new Date()
): EstadoDocumentos {
  const docs = documentos ?? {}
  const faltantes = documentosRequeridos(tipoPersona)
    .filter((clave) => !docs[clave])
    .map((clave) => DOCUMENTOS.find((d) => d.clave === clave)!.etiqueta)
  const avisos: string[] = []
  if (docs.camara) {
    const dias = Math.floor((hoy.getTime() - new Date(`${docs.camara}T12:00:00`).getTime()) / 86_400_000)
    if (dias > 30) avisos.push(`La cámara de comercio es de hace ${dias} días (pedir una de máximo 30)`)
  }
  return { faltantes, avisos }
}
