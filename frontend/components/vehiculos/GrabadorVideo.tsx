'use client'

/* --------- GRABAR VIDEO SIN SALIR DE LA PÁGINA ---------
 * La cámara del sistema graba en la máxima calidad (unos segundos en 4K ya pasan
 * de 50 MB) y, mientras está abierta, el teléfono puede cerrar la pestaña por
 * memoria. Aquí se graba dentro de la página, como la app: calidad media (720p,
 * ~2,5 Mbps) y corte automático a los 60 s, así cada video pesa unos 20 MB.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { Circle, Loader2, Square, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { MAX_VIDEO_SECONDS } from '@/lib/vehiculos/modelo'

const TIPOS = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9,opus',
  'video/webm',
]

/** Se puede grabar dentro de la página (si no, se usa la cámara del sistema). */
export function puedeGrabarEnPagina(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.MediaRecorder === 'function' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function'
  )
}

function tipoSoportado(): string {
  for (const t of TIPOS) {
    try {
      if (MediaRecorder.isTypeSupported(t)) return t
    } catch {
      // Navegadores viejos sin isTypeSupported.
    }
  }
  return ''
}

type Fase = 'abriendo' | 'lista' | 'grabando' | 'procesando'

export function GrabadorVideo({
  onListo,
  onCerrar,
  onSinCamara,
}: {
  onListo: (video: Blob) => void
  onCerrar: () => void
  /** No se pudo abrir la cámara aquí: usar la del sistema. */
  onSinCamara: (motivo: string) => void
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const grabador = useRef<MediaRecorder | null>(null)
  const partes = useRef<Blob[]>([])
  const inicio = useRef(0)
  const [fase, setFase] = useState<Fase>('abriendo')
  const [segundos, setSegundos] = useState(0)
  // Las funciones de afuera se leen por referencia para no reabrir la cámara.
  const cb = useRef({ onListo, onCerrar, onSinCamara })
  useEffect(() => {
    cb.current = { onListo, onCerrar, onSinCamara }
  })

  const apagar = () => {
    stream.current?.getTracks().forEach((t) => t.stop())
    stream.current = null
  }

  useEffect(() => {
    let vivo = true
    const abrir = async () => {
      const video = { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } }
      let s: MediaStream | null = null
      try {
        s = await navigator.mediaDevices.getUserMedia({ video, audio: true })
      } catch (e) {
        // Sin micrófono (o sin permiso): se graba sin sonido antes que fallar.
        const nombre = e instanceof DOMException ? e.name : ''
        if (nombre === 'NotAllowedError' || nombre === 'NotFoundError' || nombre === 'NotReadableError' || nombre === 'OverconstrainedError') {
          try {
            s = await navigator.mediaDevices.getUserMedia({ video, audio: false })
          } catch (e2) {
            if (vivo) cb.current.onSinCamara(e2 instanceof DOMException && e2.name === 'NotAllowedError' ? 'permiso' : 'error')
            return
          }
        } else {
          if (vivo) cb.current.onSinCamara('error')
          return
        }
      }
      if (!vivo) {
        s.getTracks().forEach((t) => t.stop())
        return
      }
      stream.current = s
      const v = videoRef.current
      if (v) {
        v.srcObject = s
        v.muted = true
        await v.play().catch(() => undefined)
      }
      setFase('lista')
    }
    void abrir()
    return () => {
      vivo = false
      try {
        if (grabador.current && grabador.current.state !== 'inactive') {
          grabador.current.ondataavailable = null
          grabador.current.onstop = null
          grabador.current.stop()
        }
      } catch {
        // Ya estaba detenido.
      }
      apagar()
    }
  }, [])

  const detener = useCallback(() => {
    const r = grabador.current
    if (!r || r.state === 'inactive') return
    setFase('procesando')
    try {
      r.requestData()
    } catch {
      // Algunos navegadores no lo permiten justo antes de detener.
    }
    r.stop()
  }, [])

  // Cronómetro y corte automático a los 60 s.
  useEffect(() => {
    if (fase !== 'grabando') return
    const id = setInterval(() => {
      const s = Math.floor((Date.now() - inicio.current) / 1000)
      setSegundos(s)
      if (s >= MAX_VIDEO_SECONDS) detener()
    }, 250)
    return () => clearInterval(id)
  }, [fase, detener])

  const empezar = () => {
    const s = stream.current
    if (!s) return
    const tipo = tipoSoportado()
    let r: MediaRecorder
    try {
      r = new MediaRecorder(s, {
        ...(tipo ? { mimeType: tipo } : {}),
        videoBitsPerSecond: 2_500_000,
        audioBitsPerSecond: 96_000,
      })
    } catch {
      try {
        r = new MediaRecorder(s)
      } catch {
        apagar()
        cb.current.onSinCamara('error')
        return
      }
    }
    partes.current = []
    r.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) partes.current.push(e.data)
    }
    r.onstop = () => {
      const mime = (r.mimeType || tipo || 'video/webm').split(';')[0]
      const blob = new Blob(partes.current, { type: mime })
      partes.current = []
      apagar()
      if (blob.size === 0) {
        cb.current.onSinCamara('vacio')
        return
      }
      cb.current.onListo(blob)
    }
    r.onerror = () => {
      apagar()
      cb.current.onSinCamara('error')
    }
    grabador.current = r
    inicio.current = Date.now()
    setSegundos(0)
    // Fragmentos de 1 s: si algo falla a la mitad, no se pierde todo en memoria de golpe.
    r.start(1000)
    setFase('grabando')
  }

  const restantes = Math.max(0, MAX_VIDEO_SECONDS - segundos)

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      <div className="flex items-center justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <span className="text-sm font-medium">
          {fase === 'grabando' ? (
            <span className="inline-flex items-center gap-2">
              <span className="size-2.5 animate-pulse rounded-full bg-red-500" />
              {String(Math.floor(segundos / 60)).padStart(1, '0')}:{String(segundos % 60).padStart(2, '0')} · quedan {restantes} s
            </span>
          ) : (
            `Video de máximo ${MAX_VIDEO_SECONDS} segundos`
          )}
        </span>
        <button
          type="button"
          aria-label="Cerrar"
          disabled={fase === 'procesando'}
          onClick={() => {
            if (fase === 'grabando' && !confirm('¿Descartar este video?')) return
            cb.current.onCerrar()
          }}
          className="flex size-10 items-center justify-center rounded-full bg-white/15"
        >
          <X className="size-5" />
        </button>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <video ref={videoRef} className="max-h-full w-full object-contain" playsInline muted autoPlay />
        {fase === 'abriendo' || fase === 'procesando' ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60 text-sm">
            <Loader2 className="size-6 animate-spin" />
            {fase === 'abriendo' ? 'Abriendo la cámara…' : 'Preparando el video…'}
          </div>
        ) : null}
      </div>

      <div className="flex items-center justify-center p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {fase === 'grabando' ? (
          <Button type="button" onClick={detener} className="h-16 w-16 rounded-full bg-white p-0 text-red-600 hover:bg-white/90" aria-label="Detener">
            <Square className="size-7 fill-current" />
          </Button>
        ) : (
          <Button
            type="button"
            onClick={empezar}
            disabled={fase !== 'lista'}
            className="h-16 w-16 rounded-full bg-white p-0 text-red-600 hover:bg-white/90"
            aria-label="Grabar"
          >
            <Circle className="size-9 fill-current" />
          </Button>
        )}
      </div>
    </div>
  )
}
