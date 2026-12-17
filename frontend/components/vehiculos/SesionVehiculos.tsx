'use client'

/* --------- SESIÓN QUE NO SE CAE MIENTRAS SE LLENA EL FORMULARIO ---------
 * - Mientras la página está abierta la sesión se renueva sola (cada pocos minutos,
 *   al volver a la pestaña y al recuperar la señal), aunque no se cambie de página.
 * - Si aun así se vence, antes de guardar se pide la contraseña AQUÍ MISMO, en una
 *   ventana sobre el formulario: no se sale de la página ni se pierde nada.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Loader2, LockKeyhole } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { createClient } from '@/lib/supabase/client'

type Sesion = {
  /** true si hay sesión válida (la renueva o pide la contraseña si hace falta). */
  asegurarSesion: () => Promise<boolean>
  /** Abre la ventana para volver a entrar; true si entró. */
  pedirInicio: () => Promise<boolean>
  /** Comprueba (y renueva) la sesión sin pedir nada. */
  haySesion: () => Promise<boolean>
}

const Ctx = createContext<Sesion | null>(null)

export function useSesionVehiculos(): Sesion {
  const s = useContext(Ctx)
  if (!s) throw new Error('useSesionVehiculos fuera de SesionVehiculos')
  return s
}

/** Mensajes de error que significan "la sesión se venció". */
export function esErrorDeSesion(mensaje: string | null | undefined): boolean {
  const m = (mensaje || '').toLowerCase()
  return m.includes('sesión expir') || m.includes('sesion expir') || m.includes('inicia sesión') || m.includes('iniciar sesión')
}

const RENOVAR_CADA_MS = 4 * 60 * 1000
/** Se renueva si al token le quedan menos de 10 minutos. */
const MARGEN_S = 10 * 60

export function SesionVehiculos({
  email,
  userId,
  vistaPrevia,
  children,
}: {
  email: string | null
  userId: string
  vistaPrevia?: boolean
  children: ReactNode
}) {
  const [abierta, setAbierta] = useState(false)
  const [password, setPassword] = useState('')
  const [entrando, setEntrando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const espera = useRef<((ok: boolean) => void)[]>([])

  const cliente = useMemo(() => (vistaPrevia ? null : createClient()), [vistaPrevia])

  const renovar = useCallback(async (): Promise<boolean> => {
    if (!cliente) return true
    try {
      const { data } = await cliente.auth.getSession()
      const s = data.session
      if (s && s.user.id === userId && (s.expires_at ?? 0) - Date.now() / 1000 > MARGEN_S) return true
      if (!s) return false
      const r = await cliente.auth.refreshSession()
      return !!r.data.session && r.data.session.user.id === userId
    } catch {
      // Sin señal no se puede comprobar: no es que la sesión se haya cerrado.
      return typeof navigator !== 'undefined' && navigator.onLine === false
    }
  }, [cliente, userId])

  // Renovación en segundo plano mientras la página esté abierta.
  useEffect(() => {
    if (!cliente) return
    const tocar = () => {
      if (document.visibilityState === 'visible') void renovar()
    }
    tocar()
    const id = setInterval(tocar, RENOVAR_CADA_MS)
    document.addEventListener('visibilitychange', tocar)
    window.addEventListener('online', tocar)
    window.addEventListener('focus', tocar)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tocar)
      window.removeEventListener('online', tocar)
      window.removeEventListener('focus', tocar)
    }
  }, [cliente, renovar])

  const cerrar = useCallback((ok: boolean) => {
    setAbierta(false)
    setPassword('')
    setError(null)
    const pendientes = espera.current
    espera.current = []
    pendientes.forEach((fn) => fn(ok))
  }, [])

  const pedirInicio = useCallback((): Promise<boolean> => {
    if (!cliente) return Promise.resolve(true)
    return new Promise((resolve) => {
      espera.current.push(resolve)
      setAbierta(true)
    })
  }, [cliente])

  const asegurarSesion = useCallback(async (): Promise<boolean> => {
    if (await renovar()) return true
    return pedirInicio()
  }, [renovar, pedirInicio])

  const entrar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!cliente || !email || !password) return
    setEntrando(true)
    setError(null)
    try {
      const { data, error: err } = await cliente.auth.signInWithPassword({ email, password })
      if (err || !data.session) {
        const estado = (err as { status?: number } | null)?.status
        setError(
          estado === 429
            ? 'Demasiados intentos. Espera unos minutos.'
            : typeof navigator !== 'undefined' && navigator.onLine === false
              ? 'Sin internet. Intenta cuando vuelva la señal; el formulario sigue guardado.'
              : 'Contraseña incorrecta.'
        )
        return
      }
      if (data.session.user.id !== userId) {
        // Otra cuenta: el formulario está a nombre de quien lo empezó.
        await cliente.auth.signOut({ scope: 'local' })
        setError('Esa no es la cuenta con la que empezaste el formulario.')
        return
      }
      cerrar(true)
    } catch {
      setError('No se pudo conectar. Revisa la señal e intenta de nuevo.')
    } finally {
      setEntrando(false)
    }
  }

  const valor = useMemo(() => ({ asegurarSesion, pedirInicio, haySesion: renovar }), [asegurarSesion, pedirInicio, renovar])

  return (
    <Ctx.Provider value={valor}>
      {children}
      {abierta ? (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-3 sm:items-center">
          <form onSubmit={entrar} className="w-full max-w-sm space-y-3 rounded-xl bg-background p-4 shadow-xl">
            <div className="flex items-center gap-2 font-semibold">
              <LockKeyhole className="size-5 text-primary" /> Tu sesión se cerró
            </div>
            <p className="text-sm text-muted-foreground">
              Escribe tu contraseña para seguir. <strong>Lo que llenaste no se pierde</strong>: sigue en este teléfono.
            </p>
            <Input value={email ?? ''} readOnly className="h-11 text-base" aria-label="Correo" />
            <Input
              type="password"
              autoFocus
              autoComplete="current-password"
              placeholder="Contraseña"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11 text-base"
            />
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="h-11 flex-1" onClick={() => cerrar(false)} disabled={entrando}>
                Más tarde
              </Button>
              <Button type="submit" className="h-11 flex-1" disabled={entrando || !password}>
                {entrando ? <Loader2 className="animate-spin" /> : null} Entrar
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </Ctx.Provider>
  )
}
