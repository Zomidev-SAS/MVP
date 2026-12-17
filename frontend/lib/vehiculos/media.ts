'use client'

/* --------- FOTOS, VIDEOS Y FIRMAS DESDE EL CELULAR ---------
 * - Las fotos se comprimen al elegirlas (1280 px, JPEG 0.7, como la app), así la
 *   subida pesa poco aunque la señal sea mala.
 * - Cada archivo tiene una ruta fija en Storage (formularios/<form>/<archivo>), así
 *   que si se corta la red y se reintenta, no se duplica: "ya existe" cuenta como subido.
 * - Reintentos automáticos con espera creciente ante cortes o errores 5xx.
 */

import { createClient } from '@/lib/supabase/client'
import { BUCKET_FOTOS, MAX_PHOTO_BYTES, MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS } from '@/lib/vehiculos/modelo'

export type Adjunto = {
  /** Identificador estable: define la ruta en Storage. */
  id: string
  tipo: 'foto' | 'video'
  blob?: Blob
  /** URL pública cuando ya subió. */
  url?: string
  /** URL local para la vista previa (no se guarda). */
  preview?: string
  nombre?: string
}

export class ErrorMedia extends Error {
  constructor(public readonly mensaje: string) {
    super(mensaje)
    this.name = 'ErrorMedia'
  }
}

export function idAleatorio(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  // Respaldo para navegadores sin randomUUID (contexto no seguro).
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/* --------- COMPRESIÓN --------- */

async function decodificar(file: Blob): Promise<{ fuente: CanvasImageSource; ancho: number; alto: number; liberar: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { fuente: bmp, ancho: bmp.width, alto: bmp.height, liberar: () => bmp.close() }
    } catch {
      // Algunos navegadores no decodifican ciertos formatos con createImageBitmap: se intenta con <img>.
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return { fuente: img, ancho: img.naturalWidth, alto: img.naturalHeight, liberar: () => URL.revokeObjectURL(url) }
  } catch {
    URL.revokeObjectURL(url)
    throw new ErrorMedia('No se pudo leer la foto. Tómala de nuevo con la cámara o elige otra.')
  }
}

function canvasABlob(canvas: HTMLCanvasElement, tipo: string, calidad: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b && b.size > 0 ? resolve(b) : reject(new ErrorMedia('No se pudo procesar la imagen.'))), tipo, calidad)
  })
}

/** Reduce a máximo 1280 px por lado y JPEG 0.7 (igual que la app). */
export async function comprimirFoto(file: Blob, maxLado = 1280, calidad = 0.7): Promise<Blob> {
  if (file.size > MAX_PHOTO_BYTES * 2) {
    throw new ErrorMedia('La foto es demasiado pesada. Tómala de nuevo con menor resolución.')
  }
  const { fuente, ancho, alto, liberar } = await decodificar(file)
  try {
    if (!ancho || !alto) throw new ErrorMedia('La foto está dañada. Tómala de nuevo.')
    const escala = Math.min(1, maxLado / Math.max(ancho, alto))
    const w = Math.max(1, Math.round(ancho * escala))
    const h = Math.max(1, Math.round(alto * escala))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new ErrorMedia('El navegador no pudo procesar la foto.')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(fuente, 0, 0, w, h)
    return await canvasABlob(canvas, 'image/jpeg', calidad)
  } finally {
    liberar()
  }
}

export async function validarVideo(file: File): Promise<void> {
  if (file.size > MAX_VIDEO_BYTES) {
    throw new ErrorMedia(`El video "${file.name}" supera 50 MB. Graba uno más corto (máximo ${MAX_VIDEO_SECONDS} s).`)
  }
  const duracion = await new Promise<number | null>((resolve) => {
    const url = URL.createObjectURL(file)
    const v = document.createElement('video')
    v.preload = 'metadata'
    const fin = (d: number | null) => {
      URL.revokeObjectURL(url)
      resolve(d)
    }
    v.onloadedmetadata = () => fin(Number.isFinite(v.duration) ? v.duration : null)
    v.onerror = () => fin(null)
    setTimeout(() => fin(null), 8000)
    v.src = url
  })
  if (duracion !== null && duracion > MAX_VIDEO_SECONDS + 1) {
    throw new ErrorMedia(`El video "${file.name}" dura más de ${MAX_VIDEO_SECONDS} segundos.`)
  }
}

/** Sin fetch(): la política de seguridad del panel no permite conectar a data: URLs. */
export async function dataUrlABlob(dataUrl: string): Promise<Blob> {
  const coma = dataUrl.indexOf(',')
  const cabecera = dataUrl.slice(0, coma)
  const tipo = /data:([^;]+)/.exec(cabecera)?.[1] || 'application/octet-stream'
  const datos = dataUrl.slice(coma + 1)
  if (!cabecera.includes(';base64')) return new Blob([decodeURIComponent(datos)], { type: tipo })
  const bin = atob(datos)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: tipo })
}

/* --------- SUBIDA --------- */

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms))

function extension(contentType: string) {
  if (contentType === 'image/png') return 'png'
  if (contentType === 'video/quicktime') return 'mov'
  if (contentType.startsWith('video/')) return 'mp4'
  return 'jpg'
}

function mensajeSubida(status: number | undefined, detalle: string, que: string): string {
  const d = detalle.toLowerCase()
  if (status === 401 || status === 403 || d.includes('jwt') || d.includes('unauthorized')) {
    return 'Tu sesión expiró. Vuelve a iniciar sesión: el formulario queda guardado en este teléfono.'
  }
  if (status === 413 || d.includes('too large') || d.includes('exceeded')) {
    return `${que} es demasiado pesado. Quítalo y adjunta uno más liviano.`
  }
  if (d.includes('mime') || d.includes('content-type')) return `${que} tiene un formato no permitido. Quítalo y vuelve a adjuntarlo.`
  return `No se pudo subir ${que.toLowerCase()}. Revisa la señal e intenta guardar de nuevo.`
}

/**
 * Sube un archivo al bucket "fotos" en una ruta fija y devuelve la URL pública.
 * Reintenta hasta 4 veces ante fallas de red o del servidor.
 */
export async function subirArchivo(ruta: string, blob: Blob, contentType: string, que: string): Promise<string> {
  if (!blob || blob.size === 0) throw new ErrorMedia(`${que} está vacío. Quítalo y vuelve a adjuntarlo.`)
  const supabase = createClient()
  const storage = supabase.storage.from(BUCKET_FOTOS)
  let ultimo = ''
  let ultimoStatus: number | undefined

  for (let intento = 0; intento < 4; intento++) {
    if (intento > 0) await esperar(1000 * 2 ** (intento - 1))
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      ultimo = 'offline'
      continue
    }
    try {
      const { error } = await storage.upload(ruta, blob, { contentType, upsert: false, cacheControl: '3600' })
      if (!error) return storage.getPublicUrl(ruta).data.publicUrl
      const e = error as { message?: string; statusCode?: string | number; status?: number }
      const status = Number(e.status ?? e.statusCode) || undefined
      const msg = String(e.message || '')
      // Ya estaba subido en un intento anterior (ruta fija): cuenta como éxito.
      if (status === 409 || Number(e.statusCode) === 409 || /already exists|duplicate/i.test(msg)) {
        return storage.getPublicUrl(ruta).data.publicUrl
      }
      ultimo = msg
      ultimoStatus = status
      // Errores que no se arreglan reintentando.
      if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) break
    } catch (e) {
      ultimo = e instanceof Error ? e.message : String(e)
    }
  }
  if (ultimo === 'offline') throw new ErrorMedia('Sin conexión a internet. El formulario sigue guardado en este teléfono; intenta cuando tengas señal.')
  throw new ErrorMedia(mensajeSubida(ultimoStatus, ultimo, que))
}

export function rutaAdjunto(formId: string, adj: Adjunto, contentType: string) {
  return adj.tipo === 'video'
    ? `formularios/${formId}/videos/${adj.id}.${extension(contentType)}`
    : `formularios/${formId}/${adj.id}.jpg`
}

/* --------- ADJUNTOS EN EL BORRADOR ---------
 * En IndexedDB se guardan los bytes (ArrayBuffer), no el Blob: algunos navegadores
 * (Safari, vistas web) devuelven Blobs ilegibles al recargar la página.
 */

export type AdjuntoGuardado = Omit<Adjunto, 'blob' | 'preview'> & { bytes?: ArrayBuffer; mime?: string }

const bytesCache = new WeakMap<Blob, ArrayBuffer>()

export async function adjuntoParaBorrador(a: Adjunto): Promise<AdjuntoGuardado> {
  const { blob, preview: _preview, ...resto } = a
  void _preview
  if (!blob) return resto
  let bytes = bytesCache.get(blob)
  if (!bytes) {
    bytes = await blob.arrayBuffer()
    bytesCache.set(blob, bytes)
  }
  return { ...resto, bytes, mime: blob.type }
}

export function adjuntoDesdeBorrador(g: AdjuntoGuardado & { blob?: Blob }): Adjunto {
  const { bytes, mime, ...resto } = g
  if (bytes && bytes.byteLength > 0) {
    const blob = new Blob([bytes], { type: mime || (g.tipo === 'video' ? 'video/mp4' : 'image/jpeg') })
    bytesCache.set(blob, bytes)
    return { ...resto, blob }
  }
  // Borrador viejo o sin bytes: si ya estaba subido sirve la URL; si no, se descarta al validar.
  return { ...resto, blob: undefined }
}
