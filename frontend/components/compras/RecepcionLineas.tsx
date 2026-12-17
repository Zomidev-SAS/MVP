'use client'

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  asignarCodigoLineaOC,
  buscarProductosOC,
  registrarRecepcionItem,
  type VerificacionRegistrada,
} from '@/lib/supabase/ordenes-compra-actions'
import { CampoSugerencias } from '@/components/compras/CampoSugerencias'
import { criterioMuestreo } from '@/lib/compras/muestreo'
import {
  resumenRecepcion,
  type OrdenCompra,
  type OrdenCompraItem,
  type ProductoSugerido,
} from '@/lib/types/orden-compra'

function formatearNumero(n: number): string {
  return n.toLocaleString('es-CO', { maximumFractionDigits: 2 })
}

function formatearMomento(iso: string | null | undefined): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleString('es-CO', {
    timeZone: 'America/Bogota',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Lo que se escribe en cada producto antes de pulsar "Registrar entrega". */
interface Captura {
  llegaron: string
  /** Se abrió "¿Hubo rechazo?": muestra rechazadas y causa. */
  conRechazo: boolean
  rechazadas: string
  observacion: string
}

const CAPTURA_VACIA: Captura = { llegaron: '', conRechazo: false, rechazadas: '', observacion: '' }

interface RecepcionLineaProps {
  orden: OrdenCompra
  item: OrdenCompraItem
  entregas: VerificacionRegistrada[]
  captura: Captura
  onCaptura: (cambio: Partial<Captura>) => void
  puedeAsignarCodigo: boolean
  onActualizado: () => void
}

function RecepcionLinea({
  orden,
  item,
  entregas,
  captura,
  onCaptura,
  puedeAsignarCodigo,
  onActualizado,
}: RecepcionLineaProps) {
  const [asignando, setAsignando] = useState(false)
  const [busquedaCodigo, setBusquedaCodigo] = useState('')
  const sinCodigo = item.codigo_producto === 'SIN-CODIGO'
  const resumen = resumenRecepcion(item)
  const editable = orden.estado === 'en_curso' && !resumen.completa

  // Lo recibido antes de que existiera el registro por entrega no tiene fecha propia.
  const conFecha = entregas.reduce((s, e) => s + e.aceptadas, 0)
  const sinDetalle = Math.max(0, resumen.recibida - conFecha)

  async function asignarCodigo(producto: ProductoSugerido) {
    const res = await asignarCodigoLineaOC(orden.id, item.id, producto.codigo_producto)
    if (res.ok) {
      toast.success(`Código ${producto.codigo_producto} asignado.`)
      setAsignando(false)
      setBusquedaCodigo('')
      onActualizado()
    } else {
      toast.error(res.error)
    }
  }

  const muestreo = criterioMuestreo(item.descripcion ?? item.nombre_producto)
  const conRechazo = captura.conRechazo

  return (
    <div className="space-y-1 rounded-md border bg-muted/30 p-2 text-xs">
      <p className="font-medium text-foreground">
        {item.descripcion}
        <span className="ml-1 font-mono text-[11px] font-normal text-muted-foreground">{item.codigo_producto}</span>
        {sinCodigo && (
          <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
            Sin código
          </span>
        )}
      </p>
      {sinCodigo && puedeAsignarCodigo && (
        <div className="pt-1">
          {asignando ? (
            <div className="max-w-sm space-y-1">
              <CampoSugerencias<ProductoSugerido>
                value={busquedaCodigo}
                onChange={setBusquedaCodigo}
                buscar={buscarProductosOC}
                onSeleccionar={asignarCodigo}
                claveItem={(p) => p.codigo_producto}
                renderItem={(p) => (
                  <span>
                    <span className="font-medium">{p.nombre_producto}</span>
                    <span className="text-muted-foreground"> — {p.codigo_producto}</span>
                  </span>
                )}
                placeholder="Busca el producto por nombre o código"
              />
              <Button type="button" variant="ghost" size="sm" className="h-6 px-1 text-xs" onClick={() => setAsignando(false)}>
                Cancelar
              </Button>
            </div>
          ) : (
            <Button type="button" variant="outline" size="sm" className="h-6 px-2 text-xs" onClick={() => setAsignando(true)}>
              Asignar código
            </Button>
          )}
        </div>
      )}
      <p className="text-muted-foreground">
        Pedidas {formatearNumero(resumen.pedida)} · Recibidas {formatearNumero(resumen.recibida)} ·{' '}
        <span className={resumen.completa ? 'font-semibold text-emerald-700' : 'font-semibold text-foreground'}>
          {resumen.completa ? 'Completa' : `Restan ${formatearNumero(resumen.restante)}`}
        </span>
      </p>
      {item.observaciones?.trim() && <p className="text-foreground">Nota: {item.observaciones.trim()}</p>}

      {/* Línea de tiempo de las entregas de este producto */}
      {(entregas.length > 0 || sinDetalle > 0) && (
        <ol className="ml-1 space-y-0.5 border-l-2 border-primary/30 py-0.5 pl-3">
          {sinDetalle > 0 && (
            <li className="relative text-muted-foreground">
              <span aria-hidden className="absolute -left-[17px] top-1 h-2 w-2 rounded-full bg-muted-foreground/40" />
              Llegaron {formatearNumero(sinDetalle)}
              {entregas.length === 0 && item.cantidad_recibida_at
                ? ` · ${formatearMomento(item.cantidad_recibida_at)}`
                : ' (antes del registro por entrega)'}
            </li>
          )}
          {entregas.map((e) => (
            <li key={e.id} className="relative">
              <span aria-hidden className="absolute -left-[17px] top-1 h-2 w-2 rounded-full bg-primary" />
              <span className="font-medium text-foreground">{formatearMomento(e.fecha)}</span>
              <span className="text-muted-foreground">
                {' '}· llegaron {formatearNumero(e.aceptadas + e.rechazadas)}
                {e.rechazadas > 0 && (
                  <span className="text-destructive"> ({formatearNumero(e.rechazadas)} rechazadas)</span>
                )}
                {e.numero_factura && ` · Fact. ${e.numero_factura}`}
                {e.verifico && ` · ${e.verifico}`}
              </span>
              {e.observacion && <span className="block text-muted-foreground">{e.observacion}</span>}
            </li>
          ))}
        </ol>
      )}

      {editable && (
        <div className="space-y-1 pt-1">
          {muestreo && <p className="text-muted-foreground">Verificar: {muestreo}</p>}
          <div className="flex flex-wrap items-center gap-1">
            <Input
              type="number"
              min={0}
              step="any"
              value={captura.llegaron}
              onChange={(e) => onCaptura({ llegaron: e.target.value })}
              placeholder="Llegaron"
              aria-label={`Unidades que llegaron de ${item.descripcion}`}
              className="h-7 w-24 text-xs"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => onCaptura({ llegaron: String(resumen.restante) })}
            >
              Todo ({formatearNumero(resumen.restante)})
            </Button>
            {conRechazo ? (
              <Input
                type="number"
                min={0}
                step="any"
                value={captura.rechazadas}
                onChange={(e) => onCaptura({ rechazadas: e.target.value })}
                placeholder="Rechazadas"
                aria-label="Unidades rechazadas en la verificación"
                className="h-7 w-24 text-xs"
              />
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground"
                onClick={() => onCaptura({ conRechazo: true })}
              >
                ¿Hubo rechazo?
              </Button>
            )}
          </div>
          {conRechazo && (
            <Input
              value={captura.observacion}
              onChange={(e) => onCaptura({ observacion: e.target.value })}
              placeholder="Causa del rechazo (diferencia, deterioro, especificaciones…)"
              aria-label="Observación de la verificación"
              className="h-7 text-xs"
            />
          )}
        </div>
      )}
    </div>
  )
}

interface RecepcionLineasProps {
  orden: OrdenCompra
  /** Entregas registradas de la orden (orden_compra_recepciones). */
  entregas?: VerificacionRegistrada[]
  onActualizado: () => void
  /** Compras y supervisor pueden asignar el código a las líneas SIN-CODIGO. */
  puedeAsignarCodigo?: boolean
}

/**
 * Productos de la orden con su línea de tiempo de entregas. Una entrega se registra de una
 * vez: se escribe lo que llegó de cada producto, una sola factura para todos y un botón.
 */
export function RecepcionLineas({
  orden,
  entregas = [],
  onActualizado,
  puedeAsignarCodigo = false,
}: RecepcionLineasProps) {
  const ultimaFactura = useMemo(
    () => [...entregas].reverse().find((e) => e.numero_factura?.trim())?.numero_factura ?? '',
    [entregas]
  )
  const [capturas, setCapturas] = useState<Record<number, Captura>>({})
  const [factura, setFactura] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  if (orden.items.length === 0) {
    return <span className="text-xs text-muted-foreground">—</span>
  }

  const facturaActual = factura ?? ultimaFactura
  const abierta = orden.estado === 'en_curso' && orden.items.some((i) => !resumenRecepcion(i).completa)
  const porItem = (id: number) => entregas.filter((e) => e.item_id === id)
  const pendientes = orden.items.filter((i) => Number(capturas[i.id]?.llegaron) > 0)

  function cambiar(id: number, cambio: Partial<Captura>) {
    setCapturas((prev) => ({ ...prev, [id]: { ...(prev[id] ?? CAPTURA_VACIA), ...cambio } }))
  }

  async function registrarEntrega() {
    if (pendientes.length === 0) {
      toast.error('Escribe cuántas unidades llegaron en al menos un producto.')
      return
    }
    // Se valida todo antes de guardar nada.
    for (const item of pendientes) {
      const c = capturas[item.id]
      const n = Number(c.llegaron)
      const r = c.conRechazo && c.rechazadas.trim() ? Number(c.rechazadas) : 0
      if (!Number.isFinite(r) || r < 0 || r > n) {
        toast.error(`${item.descripcion}: las rechazadas no pueden ser más que las que llegaron.`)
        return
      }
      if (r > 0 && !c.observacion.trim()) {
        toast.error(`${item.descripcion}: escribe por qué se rechazan.`)
        return
      }
      if (n - r > resumenRecepcion(item).restante) {
        toast.error(`${item.descripcion}: supera lo que falta (${formatearNumero(resumenRecepcion(item).restante)}).`)
        return
      }
    }

    setGuardando(true)
    const fallidos: string[] = []
    let registrados = 0
    try {
      for (const item of pendientes) {
        const c = capturas[item.id]
        const res = await registrarRecepcionItem(orden.id, item.id, Number(c.llegaron), {
          rechazadas: c.conRechazo && c.rechazadas.trim() ? Number(c.rechazadas) : 0,
          numeroFactura: facturaActual,
          observacion: c.observacion.trim(),
        })
        if (res.ok) {
          registrados++
          setCapturas((prev) => {
            const siguiente = { ...prev }
            delete siguiente[item.id]
            return siguiente
          })
        } else {
          fallidos.push(`${item.descripcion}: ${res.error}`)
        }
      }
    } catch (error) {
      console.error('Failed to register OC delivery:', error)
      fallidos.push('La conexión se cortó; revisa qué quedó registrado y vuelve a intentar lo que falte.')
    } finally {
      setGuardando(false)
      if (registrados > 0) onActualizado()
    }

    if (fallidos.length === 0) {
      toast.success(registrados === 1 ? 'Entrega registrada.' : `Entrega registrada en ${registrados} productos.`)
    } else {
      toast.error(fallidos.join('\n'), { duration: 12000 })
    }
  }

  return (
    <div className="space-y-2">
      {orden.items.map((item) => (
        <RecepcionLinea
          key={item.id}
          orden={orden}
          item={item}
          entregas={porItem(item.id)}
          captura={capturas[item.id] ?? CAPTURA_VACIA}
          onCaptura={(cambio) => cambiar(item.id, cambio)}
          puedeAsignarCodigo={puedeAsignarCodigo && orden.estado === 'en_curso'}
          onActualizado={onActualizado}
        />
      ))}

      {abierta && (
        <div className="sticky bottom-0 flex flex-wrap items-center gap-2 rounded-md border bg-background p-2 text-xs shadow-sm">
          <Input
            value={facturaActual}
            onChange={(e) => setFactura(e.target.value)}
            placeholder="N° factura o remisión"
            aria-label="Número de factura o remisión de esta entrega (aplica a todos los productos)"
            className="h-8 w-44 text-xs"
          />
          <Button type="button" size="sm" className="h-8" disabled={guardando || pendientes.length === 0} onClick={registrarEntrega}>
            {guardando
              ? 'Registrando…'
              : pendientes.length > 1
                ? `Registrar entrega (${pendientes.length} productos)`
                : 'Registrar entrega'}
          </Button>
          <span className="text-muted-foreground">La factura se aplica a todos los productos de la entrega.</span>
        </div>
      )}
    </div>
  )
}
