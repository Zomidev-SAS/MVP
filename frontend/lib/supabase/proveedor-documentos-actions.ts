'use server'

import { createClient } from '@/lib/supabase/server'
import { requireRole } from '@/lib/auth/require-role'
import { isDevBypassActive } from '@/lib/dev/preview-bypass'
import { ROUTE_PERMISSIONS } from '@/lib/permissions/roles'
import { esMigracionPendiente } from '@/lib/proveedores/errores'
import {
  DOCUMENTOS,
  documentoSubido,
  type ClaveDocumento,
  type DocumentoArchivo,
  type DocumentosProveedor,
} from '@/lib/proveedores/registro'

const BUCKET = 'proveedores-documentos'
/** Las acciones del servidor aceptan hasta 6 MB por envío (next.config). */
const MAX_BYTES = 5 * 1024 * 1024
const TIPOS: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}
const MENSAJE_MIGRACION = 'Falta aplicar la migración 085 en Supabase para subir documentos.'

export type DocumentoResultado =
  | { ok: true; documentos: DocumentosProveedor }
  | { ok: false; error: string }

function esClave(valor: unknown): valor is ClaveDocumento {
  return DOCUMENTOS.some((d) => d.clave === valor)
}

async function leerDocumentos(
  supabase: Awaited<ReturnType<typeof createClient>>,
  proveedorId: number
): Promise<{ documentos: DocumentosProveedor } | { error: string }> {
  const { data, error } = await supabase
    .from('proveedores')
    .select('documentos')
    .eq('id', proveedorId)
    .maybeSingle()
  if (error) {
    if (esMigracionPendiente(error)) return { error: 'Falta aplicar la migración 084 en Supabase.' }
    return { error: 'No se encontró el proveedor.' }
  }
  if (!data) return { error: 'No se encontró el proveedor.' }
  return { documentos: ((data as { documentos: DocumentosProveedor | null }).documentos ?? {}) as DocumentosProveedor }
}

/** Sube (o reemplaza) el archivo de un documento del registro FACP-01. */
export async function subirDocumentoProveedor(formData: FormData): Promise<DocumentoResultado> {
  const auth = await requireRole(ROUTE_PERMISSIONS.proveedores)
  if (!auth.ok) return { ok: false, error: auth.error }
  if (isDevBypassActive()) return { ok: false, error: 'No disponible en modo demostración.' }

  const proveedorId = Number(formData.get('proveedorId'))
  const clave = formData.get('clave')
  const archivo = formData.get('archivo')
  if (!Number.isInteger(proveedorId) || proveedorId <= 0 || !esClave(clave)) {
    return { ok: false, error: 'Datos inválidos.' }
  }
  if (!(archivo instanceof File) || archivo.size === 0) return { ok: false, error: 'Elige el archivo.' }
  const extension = TIPOS[archivo.type]
  if (!extension) return { ok: false, error: 'Sube el documento en PDF o como imagen (JPG o PNG).' }
  if (archivo.size > MAX_BYTES) return { ok: false, error: 'El archivo supera los 5 MB.' }

  const supabase = await createClient()
  const actual = await leerDocumentos(supabase, proveedorId)
  if ('error' in actual) return { ok: false, error: actual.error }

  const path = `${proveedorId}/${clave}-${Date.now()}.${extension}`
  const { error: errorSubida } = await supabase.storage
    .from(BUCKET)
    .upload(path, archivo, { contentType: archivo.type, upsert: false })
  if (errorSubida) {
    console.error('Failed to upload proveedor document:', errorSubida)
    const sinBucket = /bucket not found|not found/i.test(errorSubida.message ?? '')
    return { ok: false, error: sinBucket ? MENSAJE_MIGRACION : 'No se pudo subir el archivo.' }
  }

  const documento: DocumentoArchivo = {
    path,
    nombre: archivo.name,
    subido_at: new Date().toISOString(),
    subido_por: auth.profile.nombre ?? null,
  }
  const documentos: DocumentosProveedor = { ...actual.documentos, [clave]: documento }
  const { error } = await supabase.from('proveedores').update({ documentos }).eq('id', proveedorId)
  if (error) {
    console.error('Failed to save proveedor document:', error)
    await supabase.storage.from(BUCKET).remove([path])
    return { ok: false, error: 'No se pudo guardar el documento.' }
  }

  // El archivo anterior de ese documento ya no se usa.
  const anterior = documentoSubido(actual.documentos, clave)
  if (anterior && anterior.path !== path) await supabase.storage.from(BUCKET).remove([anterior.path])

  return { ok: true, documentos }
}

/** Enlace temporal (5 minutos) para abrir un documento. */
export async function urlDocumentoProveedor(
  proveedorId: number,
  clave: ClaveDocumento
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const auth = await requireRole(ROUTE_PERMISSIONS.proveedores)
  if (!auth.ok) return { ok: false, error: auth.error }
  if (isDevBypassActive()) return { ok: false, error: 'No disponible en modo demostración.' }

  const supabase = await createClient()
  const actual = await leerDocumentos(supabase, proveedorId)
  if ('error' in actual) return { ok: false, error: actual.error }
  const documento = documentoSubido(actual.documentos, clave)
  if (!documento) return { ok: false, error: 'Ese documento no está subido.' }

  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(documento.path, 300)
  if (error || !data) {
    console.error('Failed to sign proveedor document:', error)
    return { ok: false, error: 'No se pudo abrir el documento.' }
  }
  return { ok: true, url: data.signedUrl }
}

export async function quitarDocumentoProveedor(
  proveedorId: number,
  clave: ClaveDocumento
): Promise<DocumentoResultado> {
  const auth = await requireRole(ROUTE_PERMISSIONS.proveedores)
  if (!auth.ok) return { ok: false, error: auth.error }
  if (isDevBypassActive()) return { ok: false, error: 'No disponible en modo demostración.' }

  const supabase = await createClient()
  const actual = await leerDocumentos(supabase, proveedorId)
  if ('error' in actual) return { ok: false, error: actual.error }
  const documento = documentoSubido(actual.documentos, clave)
  const { [clave]: _quitado, ...resto } = actual.documentos
  void _quitado
  const { error } = await supabase.from('proveedores').update({ documentos: resto }).eq('id', proveedorId)
  if (error) return { ok: false, error: 'No se pudo quitar el documento.' }
  if (documento) await supabase.storage.from(BUCKET).remove([documento.path])
  return { ok: true, documentos: resto }
}
