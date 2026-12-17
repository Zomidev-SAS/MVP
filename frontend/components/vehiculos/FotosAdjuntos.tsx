'use client'

import { useEffect, useRef, useState } from 'react'
import { Camera, CheckCircle2, Images, Loader2, Trash2, Video, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ErrorMedia, comprimirFoto, esArchivoVideo, idAleatorio, validarVideo, type Adjunto } from '@/lib/vehiculos/media'
import { MAX_VIDEO_BYTES } from '@/lib/vehiculos/modelo'
import { GrabadorVideo, puedeGrabarEnPagina } from '@/components/vehiculos/GrabadorVideo'

/** Vista previa local de cada adjunto (se libera al quitarlo). */
function usePreviews(adjuntos: Adjunto[]) {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const cache = useRef(new Map<string, string>())

  useEffect(() => {
    const vivos = new Set(adjuntos.map((a) => a.id))
    let cambio = false
    for (const a of adjuntos) {
      if (!cache.current.has(a.id)) {
        const u = a.blob ? URL.createObjectURL(a.blob) : a.url
        if (u) {
          cache.current.set(a.id, u)
          cambio = true
        }
      }
    }
    for (const [id, u] of cache.current) {
      if (!vivos.has(id)) {
        if (u.startsWith('blob:')) URL.revokeObjectURL(u)
        cache.current.delete(id)
        cambio = true
      }
    }
    if (cambio) setUrls(Object.fromEntries(cache.current))
  }, [adjuntos])

  useEffect(() => {
    const c = cache.current
    return () => {
      for (const u of c.values()) if (u.startsWith('blob:')) URL.revokeObjectURL(u)
      // Si el componente se vuelve a montar, se crean URLs nuevas en vez de usar las liberadas.
      c.clear()
    }
  }, [])

  return urls
}

export function FotosAdjuntos({
  adjuntos,
  onCambio,
  deshabilitado,
  onProcesando,
}: {
  adjuntos: Adjunto[]
  onCambio: (fn: (prev: Adjunto[]) => Adjunto[]) => void
  deshabilitado?: boolean
  /** Avisa cuántas fotos se están comprimiendo (para no guardar a medias). */
  onProcesando?: (n: number) => void
}) {
  const camara = useRef<HTMLInputElement | null>(null)
  const galeria = useRef<HTMLInputElement | null>(null)
  const grabar = useRef<HTMLInputElement | null>(null)
  const [procesando, setProcesando] = useState(0)
  const [grabando, setGrabando] = useState(false)
  // Si la cámara no abre dentro de la página, el siguiente intento usa la del sistema.
  const [usarCamaraSistema, setUsarCamaraSistema] = useState(false)
  const previews = usePreviews(adjuntos)

  useEffect(() => {
    onProcesando?.(procesando)
  }, [procesando, onProcesando])

  const agregar = async (lista: FileList | null, soloVideo = false) => {
    const files = Array.from(lista ?? [])
    if (!files.length) return
    setProcesando((n) => n + files.length)
    for (const file of files) {
      try {
        if (esArchivoVideo(file, soloVideo)) {
          await validarVideo(file)
          const adj: Adjunto = { id: idAleatorio(), tipo: 'video', blob: file, nombre: file.name }
          onCambio((prev) => [...prev, adj])
        } else {
          const blob = await comprimirFoto(file)
          const adj: Adjunto = { id: idAleatorio(), tipo: 'foto', blob, nombre: file.name }
          onCambio((prev) => [...prev, adj])
        }
      } catch (e) {
        toast.error(e instanceof ErrorMedia ? e.mensaje : `No se pudo agregar "${file.name}".`)
      } finally {
        setProcesando((n) => n - 1)
      }
    }
  }

  const videoGrabado = (blob: Blob) => {
    setGrabando(false)
    if (blob.size > MAX_VIDEO_BYTES) {
      toast.error('El video quedó muy pesado. Graba uno más corto.')
      return
    }
    const adj: Adjunto = { id: idAleatorio(), tipo: 'video', blob, nombre: 'video-grabado' }
    onCambio((prev) => [...prev, adj])
  }

  const sinCamara = (motivo: string) => {
    setGrabando(false)
    setUsarCamaraSistema(true)
    toast.error(
      motivo === 'permiso'
        ? 'El navegador no tiene permiso para usar la cámara. Actívalo en los permisos del sitio, o toca "Grabar video" otra vez para usar la cámara del teléfono.'
        : 'No se pudo grabar aquí. Toca "Grabar video" otra vez para usar la cámara del teléfono.'
    )
  }

  const abrirGrabador = () => {
    if (!usarCamaraSistema && puedeGrabarEnPagina()) setGrabando(true)
    else grabar.current?.click()
  }

  const input = (
    ref: React.RefObject<HTMLInputElement | null>,
    accept: string,
    opciones: { capture?: boolean; multiple?: boolean; soloVideo?: boolean }
  ) => (
    <input
      ref={ref}
      type="file"
      accept={accept}
      multiple={opciones.multiple}
      {...(opciones.capture ? { capture: 'environment' as const } : {})}
      className="hidden"
      onChange={(e) => {
        void agregar(e.target.files, opciones.soloVideo)
        e.target.value = ''
      }}
    />
  )

  const fotos = adjuntos.filter((a) => a.tipo === 'foto').length
  const videos = adjuntos.length - fotos

  return (
    <div className="space-y-3">
      {input(camara, 'image/*', { capture: true })}
      {input(galeria, 'image/*,video/*', { multiple: true })}
      {input(grabar, 'video/*', { capture: true, soloVideo: true })}
      {grabando ? <GrabadorVideo onListo={videoGrabado} onCerrar={() => setGrabando(false)} onSinCamara={sinCamara} /> : null}
      <div className="grid grid-cols-3 gap-2">
        <Button type="button" variant="outline" className="h-14 flex-col gap-1 text-xs" disabled={deshabilitado} onClick={() => camara.current?.click()}>
          <Camera className="size-5" /> Tomar foto
        </Button>
        <Button type="button" variant="outline" className="h-14 flex-col gap-1 text-xs" disabled={deshabilitado} onClick={() => galeria.current?.click()}>
          <Images className="size-5" /> Galería
        </Button>
        <Button type="button" variant="outline" className="h-14 flex-col gap-1 text-xs" disabled={deshabilitado} onClick={abrirGrabador}>
          <Video className="size-5" /> Grabar video
        </Button>
      </div>

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          {fotos} foto{fotos === 1 ? '' : 's'} · {videos} video{videos === 1 ? '' : 's'}
          {procesando > 0 ? (
            <span className="ml-2 inline-flex items-center gap-1">
              <Loader2 className="size-3.5 animate-spin" /> procesando {procesando}…
            </span>
          ) : null}
        </span>
        {adjuntos.length ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={deshabilitado}
            onClick={() => {
              if (confirm('¿Eliminar todas las fotos y videos?')) onCambio(() => [])
            }}
          >
            <Trash2 /> Quitar todo
          </Button>
        ) : null}
      </div>

      {adjuntos.length ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {adjuntos.map((a) => (
            <div key={a.id} className="relative aspect-square overflow-hidden rounded-lg border border-border bg-muted">
              {previews[a.id] ? (
                a.tipo === 'video' ? (
                  <video src={previews[a.id]} className="size-full object-cover" muted playsInline preload="metadata" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={previews[a.id]} alt="Foto del vehículo" className="size-full object-cover" />
                )
              ) : null}
              {a.tipo === 'video' ? (
                <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 text-[10px] font-medium text-white">VIDEO</span>
              ) : null}
              {a.url ? (
                <CheckCircle2 className="absolute bottom-1 right-1 size-4 rounded-full bg-white text-emerald-600" aria-label="Subida" />
              ) : null}
              <button
                type="button"
                disabled={deshabilitado}
                aria-label="Quitar"
                onClick={() => onCambio((prev) => prev.filter((x) => x.id !== a.id))}
                className="absolute right-1 top-1 flex size-7 items-center justify-center rounded-full bg-black/60 text-white"
              >
                <X className="size-4" />
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
