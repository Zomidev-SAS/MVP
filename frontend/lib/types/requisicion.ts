import { z } from 'zod'

/** Requisición de bienes y servicios (Procedimiento de Compras y Almacén v8, 7.1). */

export type EstadoRequisicion = 'pendiente' | 'aprobada' | 'rechazada' | 'en_compra'

export const ETIQUETA_ESTADO_REQUISICION: Record<EstadoRequisicion, string> = {
  pendiente: 'Por aprobar',
  aprobada: 'Aprobada',
  rechazada: 'Rechazada',
  en_compra: 'En compra',
}

export const SERVICIOS_REQUISICION = [
  { valor: 'mantenimiento', etiqueta: 'Mantenimiento' },
  { valor: 'arreglos_locativos', etiqueta: 'Arreglos locativos' },
  { valor: 'recoleccion_residuos', etiqueta: 'Recolección de residuos' },
  { valor: 'otro', etiqueta: 'Otro' },
] as const

export const itemRequisicionSchema = z.object({
  elemento: z.string().trim().min(1, 'Escribe el elemento requerido'),
  especificaciones: z.string().trim().max(1000),
  unidad: z.string().trim().max(30),
  cantidad: z.number().positive('La cantidad debe ser mayor a cero'),
})

export const crearRequisicionSchema = z
  .object({
    tipo: z.enum(['bien', 'servicio']),
    servicio_tipo: z.enum(['', 'mantenimiento', 'arreglos_locativos', 'recoleccion_residuos', 'otro']),
    servicio_otro: z.string().trim().max(200),
    destino: z.enum(['compras', 'almacen']),
    proceso: z.string().trim().min(1, 'Indica el proceso o la estación').max(200),
    justificacion: z.string().trim().max(2000),
    observaciones: z.string().trim().max(2000),
    items: z.array(itemRequisicionSchema).min(1, 'Agrega al menos un elemento').max(50),
  })
  .refine((r) => r.tipo === 'bien' || r.servicio_tipo !== '', {
    message: 'Elige el tipo de servicio',
    path: ['servicio_tipo'],
  })

export type CrearRequisicionInput = z.infer<typeof crearRequisicionSchema>

export interface ItemRequisicion {
  id: number
  elemento: string
  especificaciones: string | null
  unidad: string | null
  cantidad: number
}

/** Datos de la orden de compra vinculada, para la trazabilidad de la requisición. */
export interface OrdenVinculada {
  id: number
  numero: string
  estado: string
  proveedor: string | null
  /** Fecha de inicio de la orden. */
  fecha_inicio: string | null
  /** Última entrega recibida (fecha real de recibo). */
  fecha_recibo: string | null
  fecha_cierre: string | null
}

export interface Requisicion {
  id: number
  tipo: 'bien' | 'servicio'
  servicio_tipo: string | null
  servicio_otro: string | null
  destino: 'compras' | 'almacen'
  proceso: string | null
  justificacion: string | null
  observaciones: string | null
  estado: EstadoRequisicion
  solicitante_id: string
  solicitante_nombre: string | null
  resuelta_por_nombre: string | null
  resuelta_at: string | null
  motivo_rechazo: string | null
  vinculada_at: string | null
  created_at: string
  items: ItemRequisicion[]
  orden: OrdenVinculada | null
}

export interface OrdenParaVincular {
  id: number
  etiqueta: string
}

export type RequisicionResultado = { ok: true; id?: number } | { ok: false; error: string }

export type ListadoRequisiciones = { filas: Requisicion[]; error?: string }
