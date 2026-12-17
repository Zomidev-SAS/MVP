'use client'

import { useEffect, useRef, useState } from 'react'
import { Eraser, PencilLine, Save, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'

const FONDO = '/vehiculos/croquis.jpeg'

/**
 * Croquis: se raya sobre el dibujo del vehículo (golpes, rayones) y se guarda
 * como imagen aparte de las fotos, igual que en la app (croquisUrl).
 */
export function Croquis({
  valor,
  onCambio,
}: {
  valor: string | null
  onCambio: (dataUrl: string | null) => void
}) {
  const [abierto, setAbierto] = useState(false)

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="block w-full overflow-hidden rounded-lg border border-input bg-white"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={valor || FONDO} alt="Croquis del vehículo" className="h-44 w-full object-contain" />
      </button>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <PencilLine className="size-4" />
          {valor ? 'Croquis guardado. Toca para editarlo.' : 'Toca para rayar sobre el croquis.'}
        </p>
        {valor ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              if (confirm('¿Eliminar el croquis?')) onCambio(null)
            }}
          >
            <Trash2 /> Limpiar croquis
          </Button>
        ) : null}
      </div>
      {abierto ? (
        <EditorCroquis
          inicial={valor}
          onCerrar={() => setAbierto(false)}
          onGuardar={(d) => {
            onCambio(d)
            setAbierto(false)
          }}
        />
      ) : null}
    </div>
  )
}

function EditorCroquis({
  inicial,
  onCerrar,
  onGuardar,
}: {
  inicial: string | null
  onCerrar: () => void
  onGuardar: (dataUrl: string) => void
}) {
  const contRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const fondoRef = useRef<HTMLImageElement | null>(null)
  const trazando = useRef(false)
  const [listo, setListo] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const pintarFondo = (img: HTMLImageElement) => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const escala = Math.min(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight)
    const w = img.naturalWidth * escala
    const h = img.naturalHeight * escala
    ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h)
  }

  useEffect(() => {
    const canvas = canvasRef.current
    const cont = contRef.current
    if (!canvas || !cont) return
    // Tamaño fijo en píxeles reales; se muestra escalado al ancho de la pantalla.
    const ancho = 1280
    const alto = Math.round((ancho * 612) / 1600) + 120
    canvas.width = ancho
    canvas.height = alto
    const img = new Image()
    img.onload = () => {
      fondoRef.current = img
      pintarFondo(img)
      if (inicial) {
        const previo = new Image()
        previo.onload = () => {
          canvas.getContext('2d')?.drawImage(previo, 0, 0, canvas.width, canvas.height)
          setListo(true)
        }
        previo.onerror = () => setListo(true)
        previo.src = inicial
      } else {
        setListo(true)
      }
    }
    img.onerror = () => setError('No se pudo cargar el croquis. Revisa la conexión y vuelve a abrirlo.')
    img.src = FONDO
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [inicial])

  const punto = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return {
      x: ((e.clientX - r.left) / r.width) * e.currentTarget.width,
      y: ((e.clientY - r.top) / r.height) * e.currentTarget.height,
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/80 p-3 sm:items-center sm:justify-center">
      <div className="flex w-full max-w-3xl flex-1 flex-col overflow-hidden rounded-xl bg-background sm:flex-none">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <p className="font-semibold">Dibuje sobre el croquis</p>
          <Button type="button" variant="ghost" size="icon" onClick={onCerrar} aria-label="Cerrar">
            <X />
          </Button>
        </div>
        <div ref={contRef} className="flex flex-1 items-center justify-center bg-muted p-2">
          {error ? (
            <p className="p-6 text-center text-sm text-destructive">{error}</p>
          ) : (
            <canvas
              ref={canvasRef}
              className="w-full touch-none rounded-md bg-white"
              onPointerDown={(e) => {
                if (!listo) return
                e.currentTarget.setPointerCapture(e.pointerId)
                trazando.current = true
                const ctx = e.currentTarget.getContext('2d')
                if (!ctx) return
                const p = punto(e)
                ctx.strokeStyle = '#d00000'
                ctx.lineWidth = 6
                ctx.lineCap = 'round'
                ctx.lineJoin = 'round'
                ctx.beginPath()
                ctx.moveTo(p.x, p.y)
                ctx.lineTo(p.x + 0.1, p.y + 0.1)
                ctx.stroke()
              }}
              onPointerMove={(e) => {
                if (!trazando.current) return
                const ctx = e.currentTarget.getContext('2d')
                const p = punto(e)
                ctx?.lineTo(p.x, p.y)
                ctx?.stroke()
              }}
              onPointerUp={() => (trazando.current = false)}
              onPointerCancel={() => (trazando.current = false)}
            />
          )}
        </div>
        <div className="grid grid-cols-3 gap-2 border-t border-border p-3">
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-11"
            onClick={() => fondoRef.current && pintarFondo(fondoRef.current)}
          >
            <Eraser /> Limpiar
          </Button>
          <Button
            type="button"
            size="lg"
            className="h-11"
            disabled={!listo || !!error}
            onClick={() => {
              const canvas = canvasRef.current
              if (canvas) onGuardar(canvas.toDataURL('image/jpeg', 0.8))
            }}
          >
            <Save /> Guardar
          </Button>
          <Button type="button" variant="secondary" size="lg" className="h-11" onClick={onCerrar}>
            Cerrar
          </Button>
        </div>
      </div>
    </div>
  )
}
