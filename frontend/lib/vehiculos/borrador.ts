'use client'

/* --------- BORRADOR EN EL TELÉFONO (IndexedDB) ---------
 * Guarda el formulario, las fotos, los videos, el croquis y las firmas mientras
 * se llena. Si el celular cierra la pestaña (pasa al abrir la cámara), se pierde
 * la señal o la sesión expira, al volver todo sigue ahí.
 * Igual que la app: un borrador por usuario y por modo, se descarta a las 24 h.
 *
 * Los datos del formulario y los archivos van en almacenes separados: cada foto o
 * video se escribe UNA sola vez. Antes se reescribían todos los archivos en cada
 * cambio del formulario, y con un video eso agotaba la memoria del teléfono.
 */

import { DRAFT_MAX_AGE_MS, type FormularioTipo } from '@/lib/vehiculos/modelo'

const DB = 'carrera-vehiculos'
const STORE = 'borradores'
const ARCHIVOS = 'archivos'

function abrir(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('sin-indexeddb'))
    const req = indexedDB.open(DB, 2)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
      if (!db.objectStoreNames.contains(ARCHIVOS)) db.createObjectStore(ARCHIVOS)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('indexeddb-bloqueado'))
  })
}

async function tx<T>(
  store: string,
  modo: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T> | void
): Promise<T | undefined> {
  const db = await abrir()
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const t = db.transaction(store, modo)
      const req = fn(t.objectStore(store))
      t.oncomplete = () => resolve(req ? req.result : undefined)
      t.onerror = () => reject(t.error)
      t.onabort = () => reject(t.error)
    })
  } finally {
    db.close()
  }
}

const clave = (userId: string, modo: FormularioTipo) => `${userId}:${modo}`
const claveArchivo = (userId: string, modo: FormularioTipo, id: string) => `${userId}:${modo}:${id}`
/** Rango de todas las claves de archivos de un borrador. */
const rangoArchivos = (userId: string, modo: FormularioTipo) =>
  IDBKeyRange.bound(`${userId}:${modo}:`, `${userId}:${modo}:￿`)

export type Borrador<T> = { guardadoEn: number; datos: T }

export async function guardarBorrador<T>(userId: string, modo: FormularioTipo, datos: T): Promise<boolean> {
  try {
    await tx(STORE, 'readwrite', (s) => s.put({ guardadoEn: Date.now(), datos } satisfies Borrador<T>, clave(userId, modo)))
    return true
  } catch {
    return false
  }
}

export async function leerBorrador<T>(userId: string, modo: FormularioTipo): Promise<T | null> {
  try {
    const b = (await tx<Borrador<T> | undefined>(STORE, 'readonly', (s) => s.get(clave(userId, modo)))) as
      | Borrador<T>
      | undefined
    if (!b) return null
    if (Date.now() - b.guardadoEn > DRAFT_MAX_AGE_MS) {
      await borrarBorrador(userId, modo)
      return null
    }
    return b.datos
  } catch {
    return null
  }
}

export async function borrarBorrador(userId: string, modo: FormularioTipo): Promise<void> {
  try {
    await tx(STORE, 'readwrite', (s) => s.delete(clave(userId, modo)))
  } catch {
    // Sin IndexedDB no hay nada que borrar.
  }
  try {
    await tx(ARCHIVOS, 'readwrite', (s) => s.delete(rangoArchivos(userId, modo)))
  } catch {
    // Igual que arriba.
  }
}

/* --------- ARCHIVOS DEL BORRADOR --------- */

/**
 * Se guarda el Blob tal cual: el navegador lo deja en disco sin copiarlo a memoria
 * (con un video de 50 MB, convertirlo a bytes podía cerrar la pestaña).
 */
type ArchivoGuardado = { blob: Blob; mime: string }

export async function guardarArchivo(userId: string, modo: FormularioTipo, id: string, blob: Blob): Promise<boolean> {
  try {
    await tx(ARCHIVOS, 'readwrite', (s) =>
      s.put({ blob, mime: blob.type } satisfies ArchivoGuardado, claveArchivo(userId, modo, id))
    )
    return true
  } catch {
    return false
  }
}

export async function borrarArchivo(userId: string, modo: FormularioTipo, id: string): Promise<void> {
  try {
    await tx(ARCHIVOS, 'readwrite', (s) => s.delete(claveArchivo(userId, modo, id)))
  } catch {
    // No es grave: se limpia al guardar o descartar el borrador.
  }
}

/** Comprueba que el archivo de verdad se puede leer (algunos navegadores devuelven Blobs rotos). */
async function legible(blob: Blob): Promise<boolean> {
  if (!blob || blob.size === 0) return false
  try {
    const muestra = await blob.slice(0, Math.min(blob.size, 64)).arrayBuffer()
    return muestra.byteLength > 0
  } catch {
    return false
  }
}

/** Devuelve los archivos del borrador que siguen legibles, por id de adjunto. */
export async function leerArchivos(userId: string, modo: FormularioTipo, ids: string[]): Promise<Map<string, Blob>> {
  const res = new Map<string, Blob>()
  if (!ids.length) return res
  let crudos: (ArchivoGuardado | undefined)[] = []
  try {
    const db = await abrir()
    try {
      crudos = await new Promise((resolve, reject) => {
        const t = db.transaction(ARCHIVOS, 'readonly')
        const s = t.objectStore(ARCHIVOS)
        const reqs = ids.map((id) => s.get(claveArchivo(userId, modo, id)))
        t.oncomplete = () => resolve(reqs.map((r) => r.result as ArchivoGuardado | undefined))
        t.onerror = () => reject(t.error)
        t.onabort = () => reject(t.error)
      })
    } finally {
      db.close()
    }
  } catch {
    return res
  }
  await Promise.all(
    ids.map(async (id, i) => {
      const a = crudos[i]
      if (a?.blob && (await legible(a.blob))) res.set(id, a.blob)
    })
  )
  return res
}
