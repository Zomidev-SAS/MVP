'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { ConfigProcedimiento } from '@/lib/proveedores/procedimiento'
import {
  actualizarConfigProcedimiento,
  fetchConfigProcedimiento,
} from '@/lib/supabase/proveedor-config-actions'

const CAMPOS: Array<{ clave: keyof ConfigProcedimiento; etiqueta: string; ayuda: string }> = [
  { clave: 'seleccionAprobado', etiqueta: 'Selección: aprobado', ayuda: 'Desde aquí entra al listado de proveedores' },
  { clave: 'seleccionContingencia', etiqueta: 'Selección: contingencia', ayuda: 'Aprobado sin entrar al listado; menos no se aprueba' },
  { clave: 'reevExcelente', etiqueta: 'Reevaluación: Excelente', ayuda: 'Puntos desde los que es Excelente' },
  { clave: 'reevBueno', etiqueta: 'Reevaluación: Bueno', ayuda: 'Puntos desde los que es Bueno' },
  { clave: 'reevRegular', etiqueta: 'Reevaluación: Regular', ayuda: 'Menos de esto es Deficiente' },
]

/** Umbrales del Procedimiento de Compras y Almacén para seleccionar y reevaluar proveedores. */
export function ProcedimientoProveedoresConfig() {
  const [config, setConfig] = useState<ConfigProcedimiento | null>(null)
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    fetchConfigProcedimiento()
      .then(setConfig)
      .catch((error) => console.error('Failed to fetch procedimiento config:', error))
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!config) return
    setGuardando(true)
    const resultado = await actualizarConfigProcedimiento(config)
    setGuardando(false)
    if (resultado.ok) toast.success('Umbrales del procedimiento guardados.')
    else toast.error(resultado.error)
  }

  if (!config) return null

  return (
    <section aria-labelledby="titulo-umbrales-procedimiento" className="max-w-2xl space-y-4">
      <div>
        <h2 id="titulo-umbrales-procedimiento" className="text-lg font-semibold">
          Umbrales del procedimiento de compras
        </h2>
        <p className="text-sm text-muted-foreground">
          Selección (numeral 7.5) y clasificación de la reevaluación anual (formato FACP-02). Por defecto, los del
          procedimiento: 70 % y 40 % para seleccionar; 90, 79 y 50 puntos para reevaluar.
        </p>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {CAMPOS.map((campo) => (
            <div key={campo.clave} className="space-y-1">
              <Label htmlFor={`umbral-${campo.clave}`}>{campo.etiqueta}</Label>
              <Input
                id={`umbral-${campo.clave}`}
                type="number"
                min={0}
                max={100}
                value={config[campo.clave]}
                onChange={(e) => setConfig({ ...config, [campo.clave]: Number(e.target.value) || 0 })}
                className="max-w-[8rem]"
              />
              <p className="text-xs text-muted-foreground">{campo.ayuda}</p>
            </div>
          ))}
        </div>
        <Button type="submit" disabled={guardando}>
          {guardando ? 'Guardando...' : 'Guardar umbrales'}
        </Button>
      </form>
    </section>
  )
}
