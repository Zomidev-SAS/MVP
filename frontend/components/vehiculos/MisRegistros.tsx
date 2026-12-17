'use client'

import { useCallback, useEffect, useState } from 'react'
import { Loader2, Mail, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { EMAIL_REGEX, etiquetaTipo } from '@/lib/vehiculos/modelo'
import { listarMisRegistros, type ContextoVehiculos, type MiRegistro } from '@/lib/supabase/vehiculos-actions'
import { CLASE_CAMPO } from '@/components/vehiculos/piezas'
import { pedirCopias } from '@/lib/vehiculos/copias-cliente'
import { cn } from '@/lib/utils'

const fecha = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('es-CO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Bogota' })
    : ''

/** Historial de lo que registró esta cuenta, con reenvío del PDF (igual que "Mis formularios" de la app). */
export function MisRegistros({ ctx, version }: { ctx: ContextoVehiculos; version: number }) {
  const [items, setItems] = useState<MiRegistro[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [abierto, setAbierto] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [enviando, setEnviando] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    setError(null)
    const r = await listarMisRegistros()
    if (r.ok) setItems(r.items)
    else setError(r.error)
  }, [])

  useEffect(() => {
    let activo = true
    listarMisRegistros().then((r) => {
      if (!activo) return
      if (r.ok) {
        setItems(r.items)
        setError(null)
      } else setError(r.error)
    })
    return () => {
      activo = false
    }
  }, [version])

  const reenviar = async (item: MiRegistro) => {
    const destino = ctx.esPrueba ? ctx.emailPrueba : email.trim()
    if (!EMAIL_REGEX.test(destino)) return toast.error('Escribe un correo válido.')
    setEnviando(item.id)
    try {
      const r = await pedirCopias(item.id, { soloPdf: true, email: destino })
      if ('error' in r) toast.error(r.error)
      else if (r.pdf.ok) {
        toast.success(`PDF reenviado a ${r.pdf.destinatarios.join(', ')}.`)
        setAbierto(null)
      } else toast.error(r.pdf.motivo || 'No se pudo enviar el PDF.')
    } finally {
      setEnviando(null)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">Mis registros</p>
          <p className="text-lg font-semibold">Historial y reenvío del PDF</p>
          <p className="text-sm text-muted-foreground">Formularios registrados con tu cuenta ({ctx.email}).</p>
        </div>
        <Button type="button" variant="outline" size="icon-lg" aria-label="Actualizar" onClick={() => void cargar()}>
          <RefreshCw />
        </Button>
      </div>

      {error ? <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}

      {items === null && !error ? (
        <p className="flex items-center gap-2 py-8 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Cargando…
        </p>
      ) : items && !items.length ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Aún no has registrado formularios con esta cuenta.
        </p>
      ) : (
        <ul className="space-y-2">
          {items?.map((it) => (
            <li key={it.id} className="rounded-xl border border-border bg-card p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">
                    <span
                      className={cn(
                        'mr-2 rounded px-1.5 py-0.5 text-xs font-medium',
                        it.tipo === 'ingreso'
                          ? 'bg-emerald-100 text-emerald-800'
                          : it.tipo === 'salida'
                            ? 'bg-sky-100 text-sky-800'
                            : 'bg-amber-100 text-amber-800'
                      )}
                    >
                      {etiquetaTipo(it.tipo)}
                    </span>
                    No. {it.numero}
                  </p>
                  <p className="truncate font-mono text-xs text-muted-foreground">{it.chasis || 'Sin VIN'}</p>
                  <p className="text-xs text-muted-foreground">
                    {[it.marca, it.tipo === 'ubicacion' ? it.ubicacion : null, fecha(it.creadoEn)].filter(Boolean).join(' · ')}
                  </p>
                </div>
                {it.tipo !== 'ubicacion' ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setAbierto(abierto === it.id ? null : it.id)
                      setEmail(it.emailDestino || '')
                    }}
                  >
                    <Mail /> PDF
                  </Button>
                ) : null}
              </div>
              {abierto === it.id ? (
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    className={CLASE_CAMPO}
                    type="email"
                    inputMode="email"
                    autoCapitalize="none"
                    value={ctx.esPrueba ? ctx.emailPrueba : email}
                    disabled={ctx.esPrueba}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                  <Button type="button" className="h-11" disabled={enviando === it.id} onClick={() => void reenviar(it)}>
                    {enviando === it.id ? <Loader2 className="animate-spin" /> : <Mail />} Reenviar PDF
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
