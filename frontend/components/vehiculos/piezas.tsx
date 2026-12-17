'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Eraser, ImageUp, PenLine } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/* --------- CONTENEDORES Y CAMPOS (pensados para el dedo en el celular) --------- */

export function Seccion({
  titulo,
  descripcion,
  children,
  className,
}: {
  titulo: string
  descripcion?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn('rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5', className)}>
      <h2 className="text-sm font-semibold uppercase tracking-wide text-foreground">{titulo}</h2>
      {descripcion ? <p className="mt-1 text-sm text-muted-foreground">{descripcion}</p> : null}
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  )
}

export const CLASE_CAMPO =
  'h-11 w-full rounded-lg border border-input bg-background px-3 text-base outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:bg-muted disabled:text-muted-foreground'

export function Campo({
  label,
  ayuda,
  error,
  children,
  htmlFor,
}: {
  label: string
  ayuda?: React.ReactNode
  error?: string | null
  children: React.ReactNode
  htmlFor?: string
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-foreground">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : ayuda ? (
        <p className="text-xs text-muted-foreground">{ayuda}</p>
      ) : null}
    </div>
  )
}

export function Selector({
  id,
  value,
  onChange,
  opciones,
  placeholder,
  disabled,
}: {
  id?: string
  value: string
  onChange: (v: string) => void
  opciones: readonly (string | { valor: string; label: string })[]
  placeholder?: string
  disabled?: boolean
}) {
  return (
    <select
      id={id}
      className={cn(CLASE_CAMPO, 'appearance-auto pr-8')}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    >
      {placeholder ? (
        <option value="" disabled={!!value}>
          {placeholder}
        </option>
      ) : null}
      {opciones.map((o) => {
        const valor = typeof o === 'string' ? o : o.valor
        const label = typeof o === 'string' ? o : o.label
        return (
          <option key={valor} value={valor}>
            {label}
          </option>
        )
      })}
    </select>
  )
}

/** Casillas tipo botón grande, dos por fila en el celular. */
export function GrupoCasillas<K extends string>({
  items,
  valores,
  onChange,
}: {
  items: readonly (readonly [K, string])[]
  valores: Record<K, boolean | number | string>
  onChange: (clave: K, valor: boolean) => void
}) {
  return (
    <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2">
      {items.map(([clave, label]) => {
        const activo = valores[clave] === true
        return (
          <button
            key={clave}
            type="button"
            role="checkbox"
            aria-checked={activo}
            onClick={() => onChange(clave, !activo)}
            className={cn(
              'flex min-h-11 items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition-colors active:scale-[0.99]',
              activo
                ? 'border-primary/60 bg-primary/5 text-foreground'
                : 'border-input bg-background text-foreground hover:bg-muted'
            )}
          >
            <span
              className={cn(
                'flex size-5 shrink-0 items-center justify-center rounded border',
                activo ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/40'
              )}
            >
              {activo ? <Check className="size-3.5" strokeWidth={3} /> : null}
            </span>
            {label}
          </button>
        )
      })}
    </div>
  )
}

/* --------- FIRMA EN PANTALLA --------- */

/**
 * Lienzo para firmar con el dedo. También permite subir una foto de la firma
 * (como la app). Devuelve un PNG en data URL; la subida a Storage se hace al guardar.
 */
export function FirmaPad({
  label,
  valor,
  onCambio,
  permitirFoto = false,
}: {
  label: string
  valor?: string
  onCambio: (dataUrl: string) => void
  permitirFoto?: boolean
}) {
  const [editando, setEditando] = useState(!valor)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const trazando = useRef(false)
  const [vacio, setVacio] = useState(true)
  const inputFoto = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!editando) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ajustar = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 3)
      const rect = canvas.getBoundingClientRect()
      canvas.width = Math.round(rect.width * dpr)
      canvas.height = Math.round(rect.height * dpr)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, rect.width, rect.height)
      ctx.lineWidth = 2.4
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.strokeStyle = '#111'
      setVacio(true)
    }
    ajustar()
  }, [editando])

  const punto = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  // La firma se guarda sola al levantar el dedo: no se pierde si nadie toca "Listo".
  const exportar = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    onCambio(canvas.toDataURL('image/png'))
  }

  const limpiar = () => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const r = canvas.getBoundingClientRect()
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, r.width, r.height)
    setVacio(true)
    onCambio('')
  }

  const subirFoto = async (file?: File | null) => {
    if (!file) return
    try {
      const url = URL.createObjectURL(file)
      const img = new Image()
      img.src = url
      await img.decode()
      const escala = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight))
      const c = document.createElement('canvas')
      c.width = Math.round(img.naturalWidth * escala)
      c.height = Math.round(img.naturalHeight * escala)
      const ctx = c.getContext('2d')
      if (!ctx) throw new Error('ctx')
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, c.width, c.height)
      ctx.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      onCambio(c.toDataURL('image/png'))
      setEditando(false)
    } catch {
      alert('No se pudo leer la foto de la firma. Intenta con otra imagen o firma en pantalla.')
    }
  }

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      {!editando && valor ? (
        <div className="space-y-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={valor} alt={label} className="h-36 w-full rounded-lg border border-input bg-white object-contain" />
          <Button type="button" variant="outline" size="lg" className="h-10 w-full" onClick={() => setEditando(true)}>
            <PenLine /> Volver a firmar
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">{vacio ? 'Firma con el dedo dentro del recuadro.' : 'Firma capturada.'}</p>
          <canvas
            ref={canvasRef}
            className="h-44 w-full touch-none rounded-lg border border-dashed border-muted-foreground/50 bg-white"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              trazando.current = true
              const ctx = e.currentTarget.getContext('2d')
              const p = punto(e)
              ctx?.beginPath()
              ctx?.moveTo(p.x, p.y)
              ctx?.lineTo(p.x + 0.1, p.y + 0.1)
              ctx?.stroke()
              setVacio(false)
            }}
            onPointerMove={(e) => {
              if (!trazando.current) return
              const ctx = e.currentTarget.getContext('2d')
              const p = punto(e)
              ctx?.lineTo(p.x, p.y)
              ctx?.stroke()
            }}
            onPointerUp={() => {
              if (!trazando.current) return
              trazando.current = false
              exportar()
            }}
            onPointerCancel={() => {
              if (!trazando.current) return
              trazando.current = false
              exportar()
            }}
          />
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" size="lg" className="h-10" onClick={limpiar}>
              <Eraser /> Limpiar
            </Button>
            <Button type="button" size="lg" className="h-10" disabled={vacio} onClick={() => setEditando(false)}>
              <Check /> Listo
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {permitirFoto ? (
              <>
                <input
                  ref={inputFoto}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    void subirFoto(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
                <Button type="button" variant="ghost" size="sm" onClick={() => inputFoto.current?.click()}>
                  <ImageUp /> Subir foto de la firma
                </Button>
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}
