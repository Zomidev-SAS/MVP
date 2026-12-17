'use client'

/* --------- BORRADOR EN EL TELÉFONO (IndexedDB) ---------
 * Guarda el formulario, las fotos, los videos, el croquis y las firmas mientras
 * se llena. Si el celular cierra la pestaña (pasa al abrir la cámara en iPhone),
 * se pierde la señal o la sesión expira, al volver todo sigue ahí.
 * Igual que la app: un borrador por usuario y por modo, se descarta a las 24 h.
 */

import { DRAFT_MAX_AGE_MS, type FormularioTipo } from '@/lib/vehiculos/modelo'

const DB = 'carrera-vehiculos'
const STORE = 'borradores'

function abrir(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('sin-indexeddb'))
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function tx<T>(modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir()
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, modo)
      const req = fn(t.objectStore(STORE))
      t.oncomplete = () => resolve(req.result)
      t.onerror = () => reject(t.error)
      t.onabort = () => reject(t.error)
    })
  } finally {
    db.close()
  }
}

const clave = (userId: string, modo: FormularioTipo) => `${userId}:${modo}`

export type Borrador<T> = { guardadoEn: number; datos: T }

export async function guardarBorrador<T>(userId: string, modo: FormularioTipo, datos: T): Promise<boolean> {
  try {
    await tx('readwrite', (s) => s.put({ guardadoEn: Date.now(), datos } satisfies Borrador<T>, clave(userId, modo)))
    return true
  } catch {
    return false
  }
}

export async function leerBorrador<T>(userId: string, modo: FormularioTipo): Promise<T | null> {
  try {
    const b = (await tx('readonly', (s) => s.get(clave(userId, modo)))) as Borrador<T> | undefined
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
    await tx('readwrite', (s) => s.delete(clave(userId, modo)))
  } catch {
    // Sin IndexedDB no hay nada que borrar.
  }
}
