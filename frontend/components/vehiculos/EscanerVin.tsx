'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ScanLine, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { normalizarVin } from '@/lib/vehiculos/modelo'

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> }
type DetectorCtor = new (opts?: { formats?: string[] }) => Detector

function detectorDisponible(): DetectorCtor | null {
  if (typeof window === 'undefined') return null
  const ctor = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector
  return ctor && typeof navigator.mediaDevices?.getUserMedia === 'function' ? ctor : null
}

const sinSuscripcion = () => () => {}

/** VIN válido: 11 a 17 caracteres, sin I, O ni Q. */
const pareceVin = (v: string) => v.length >= 11 && v.length <= 17 && !/[IOQ]/.test(v)

/**
 * Lee el código de barras del VIN con la cámara (BarcodeDetector del navegador).
 * Donde el navegador no lo soporta (iPhone/Safari), no se muestra: se escribe a mano.
 */
export function EscanerVin({ onVin }: { onVin: (vin: string) => void }) {
  const soportado = useSyncExternalStore(
    sinSuscripcion,
    () => !!detectorDisponible(),
    () => false
  )
  const [abierto, setAbierto] = useState(false)

  if (!soportado) return null

  return (
    <>
      <Button type="button" variant="outline" className="h-11 shrink-0" onClick={() => setAbierto(true)}>
        <ScanLine /> Escanear
      </Button>
      {abierto ? (
        <VistaCamara
          onCerrar={() => setAbierto(false)}
          onVin={(v) => {
            setAbierto(false)
            onVin(v)
          }}
        />
      ) : null}
    </>
  )
}

function VistaCamara({ onCerrar, onVin }: { onCerrar: () => void; onVin: (vin: string) => void }) {
  const video = useRef<HTMLVideoElement | null>(null)
  const [error, setError] = useState<string | null>(null)
  const onVinRef = useRef(onVin)
  useEffect(() => {
    onVinRef.current = onVin
  }, [onVin])

  useEffect(() => {
    const Ctor = detectorDisponible()
    if (!Ctor) return
    let stream: MediaStream | null = null
    let timer: ReturnType<typeof setTimeout> | null = null
    let activo = true
    let detector: Detector
    try {
      detector = new Ctor({ formats: ['code_39', 'code_128', 'data_matrix', 'qr_code', 'pdf417'] })
    } catch {
      // Algún formato no existe en este teléfono: se usan todos los que sí tiene.
      detector = new Ctor()
    }

    const buscar = async () => {
      if (!activo || !video.current) return
      try {
        if (video.current.readyState >= 2) {
          const codigos = await detector.detect(video.current)
          for (const c of codigos) {
            const vin = normalizarVin(c.rawValue)
            if (pareceVin(vin)) {
              onVinRef.current(vin)
              return
            }
          }
        }
      } catch {
        // Cuadro sin código: se sigue buscando.
      }
      timer = setTimeout(buscar, 250)
    }

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then(async (s) => {
        if (!activo) {
          s.getTracks().forEach((t) => t.stop())
          return
        }
        stream = s
        if (video.current) {
          video.current.srcObject = s
          await video.current.play().catch(() => undefined)
        }
        void buscar()
      })
      .catch((e: unknown) => {
        const nombre = e instanceof DOMException ? e.name : ''
        setError(
          nombre === 'NotAllowedError' || nombre === 'SecurityError'
            ? 'El navegador no tiene permiso para usar la cámara. Actívalo en el candado junto a la dirección (Permisos → Cámara) o escribe el VIN a mano.'
            : nombre === 'NotReadableError'
              ? 'Otra aplicación está usando la cámara. Ciérrala e intenta de nuevo, o escribe el VIN a mano.'
              : 'No se pudo abrir la cámara. Escribe el VIN a mano.'
        )
      })

    return () => {
      activo = false
      if (timer) clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black">
      <div className="flex items-center justify-between p-3 text-white">
        <p className="text-sm font-medium">Apunta al código de barras del VIN</p>
        <Button type="button" variant="ghost" size="icon" className="text-white hover:bg-white/10" onClick={onCerrar} aria-label="Cerrar">
          <X />
        </Button>
      </div>
      <div className="relative flex flex-1 items-center justify-center">
        {error ? (
          <p className="p-6 text-center text-sm text-white">{error}</p>
        ) : (
          <>
            <video ref={video} className="max-h-full w-full object-contain" playsInline muted />
            <div className="pointer-events-none absolute inset-x-8 top-1/2 h-24 -translate-y-1/2 rounded-lg border-2 border-white/80" />
          </>
        )}
      </div>
    </div>
  )
}
