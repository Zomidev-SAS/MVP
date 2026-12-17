/**
 * Verificación de materias primas al recibir (Procedimiento de Compras y Almacén v8, nota 2):
 * qué muestrear y qué revisar según el tipo de bien o servicio. Se elige por palabras clave
 * de la descripción del producto; si no coincide, no se sugiere nada.
 */
const REGLAS: Array<{ claves: RegExp; criterio: string }> = [
  { claves: /qu[ií]mic|espuma/i, criterio: 'Inspección visual de la caneca y la etiqueta.' },
  {
    claves: /tapa|inyecci|pl[aá]stic/i,
    criterio: 'De 1 a 1000: verificar 20 und. Visual: color. Mecánico: resistencia a la fractura.',
  },
  { claves: /tela|piso/i, criterio: 'Etiqueta y color al 100 %. Textura: verificar el 10 %.' },
  {
    claves: /tuber|tubo|\bvarilla|l[aá]mina/i,
    criterio: 'De 1 a 1000: verificar 20 und. Diámetro exterior y espesor con pie de rey; revisión visual.',
  },
  { claves: /fibra/i, criterio: 'Al 100 %: revisión visual de toda la pieza.' },
  { claves: /pegante|bostik|sika|sellante/i, criterio: 'Inspección visual del contenedor y la etiqueta.' },
  { claves: /descansa/i, criterio: 'De 1 a 100: verificar 5 und. Visual: color y fisuras.' },
  {
    claves: /dotaci|\bepp|guante|peto|monogafa|tapao[ií]do/i,
    criterio: 'Dotación: visual al 100 %. EPP: según la ficha técnica y la matriz de EPP.',
  },
  { claves: /mecaniz/i, criterio: 'De 1 a 100: verificar 5 und. Dimensiones según la orden o el plano.' },
  { claves: /pintura/i, criterio: 'De 1 a 100: verificar 5 und. Visual: color y aplicación.' },
]

export function criterioMuestreo(descripcion: string | null | undefined): string | null {
  const texto = descripcion ?? ''
  return REGLAS.find((r) => r.claves.test(texto))?.criterio ?? null
}
