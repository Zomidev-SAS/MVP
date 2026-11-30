import { z } from 'zod'
import type { ClaveDocumento, TipoPersona, TipoProveedor } from '@/lib/proveedores/registro'

/** Código que devuelven las acciones cuando la tabla o columna todavía no existe en Supabase. */
export const MIGRACION_PENDIENTE = 'migracion_pendiente'

export type OrigenProveedor = 'manual' | 'oc' | 'importado' | 'siigo'

export interface Proveedor {
  id: number
  nit: string
  nit_normalizado: string
  nombre: string
  email: string | null
  telefono: string | null
  contacto: string | null
  notas: string | null
  activo: boolean
  origen: OrigenProveedor
  created_at: string
  updated_at: string
  /** Registro FACP-01 y clasificación (migración 084; antes no vienen). */
  tipo?: TipoProveedor | null
  tipo_persona?: TipoPersona | null
  ciudad?: string | null
  representante_legal?: string | null
  producto_servicio?: string | null
  /** Fecha (AAAA-MM-DD) de cada documento entregado. */
  documentos?: Partial<Record<ClaveDocumento, string>> | null
  antecedentes_revisados_at?: string | null
  /** true: sin antecedentes fiscales; false: con antecedentes (proveedor rechazado). */
  antecedentes_ok?: boolean | null
}

export interface UltimaReevaluacion {
  anio: number
  resultado: 'continuar' | 'no_continuar'
  porcentaje: number
}

/** Proveedor con el resumen que se muestra en la lista. */
export interface ProveedorFila extends Proveedor {
  total_ordenes: number
  ordenes_puntuadas: number
  porcentaje_promedio: number | null
  ultima_reevaluacion: UltimaReevaluacion | null
}

export interface ProveedoresListado {
  filas: ProveedorFila[]
  error?: string
}

export const guardarProveedorSchema = z.object({
  nit: z
    .string()
    .trim()
    .min(1, 'El NIT es requerido')
    .refine((valor) => /\d/.test(valor), 'El NIT debe tener números'),
  nombre: z.string().trim().min(1, 'El nombre es requerido'),
  email: z
    .string()
    .trim()
    .refine((valor) => valor === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor), 'Email inválido'),
  telefono: z.string().trim(),
  contacto: z.string().trim(),
  notas: z.string().trim(),
  tipo: z.enum(['', 'A', 'B', 'C']),
  tipo_persona: z.enum(['', 'natural', 'juridica']),
  ciudad: z.string().trim(),
  representante_legal: z.string().trim(),
  producto_servicio: z.string().trim(),
  doc_rut: z.string().trim().refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Fecha inválida'),
  doc_camara: z.string().trim().refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Fecha inválida'),
  doc_bancaria: z.string().trim().refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Fecha inválida'),
  doc_cedula: z.string().trim().refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Fecha inválida'),
  /** '' sin revisar; 'sin' sin antecedentes; 'con' con antecedentes fiscales (rechazado). */
  antecedentes: z.enum(['', 'sin', 'con']),
  antecedentes_fecha: z.string().trim().refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Fecha inválida'),
})

export type GuardarProveedorInput = z.infer<typeof guardarProveedorSchema>

export type ProveedorResultado = { ok: true; id?: number } | { ok: false; error: string }

export type ImportarProveedoresResultado =
  | { ok: true; creados: number; actualizados: number }
  | { ok: false; error: string }
