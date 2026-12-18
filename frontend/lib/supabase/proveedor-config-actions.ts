'use server'

import { requireRole } from '@/lib/auth/require-role'
import { isDevBypassActive } from '@/lib/dev/preview-bypass'
import { ROUTE_PERMISSIONS } from '@/lib/permissions/roles'
import { CONFIG_DESEMPENO_DEFAULT, type ConfigDesempeno } from '@/lib/proveedores/desempeno'
import { esMigracionPendiente } from '@/lib/proveedores/errores'
import { createClient } from '@/lib/supabase/server'
import {
  configAColumnas,
  leerConfigDesempeno,
  leerConfigProcedimiento,
  procedimientoAColumnas,
} from '@/lib/supabase/proveedor-config'
import { CONFIG_PROCEDIMIENTO_DEFAULT, type ConfigProcedimiento } from '@/lib/proveedores/procedimiento'
import { configDesempenoSchema, type DesempenoResultado } from '@/lib/types/proveedor-desempeno'

export async function fetchConfigDesempeno(): Promise<ConfigDesempeno> {
  if (isDevBypassActive()) return CONFIG_DESEMPENO_DEFAULT

  const auth = await requireRole(ROUTE_PERMISSIONS.proveedores)
  if (!auth.ok) return CONFIG_DESEMPENO_DEFAULT

  const supabase = await createClient()
  return leerConfigDesempeno(supabase)
}

export async function actualizarConfigDesempeno(input: ConfigDesempeno): Promise<DesempenoResultado> {
  const parsed = configDesempenoSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }
  }

  const auth = await requireRole(ROUTE_PERMISSIONS.configuracion)
  if (!auth.ok) return { ok: false, error: 'Solo el supervisor puede cambiar la evaluación.' }

  if (isDevBypassActive()) {
    await new Promise((resolve) => setTimeout(resolve, 400))
    return { ok: true }
  }

  const supabase = await createClient()
  const { error } = await supabase.from('config_app').update(configAColumnas(parsed.data)).eq('id', 1)

  if (error) {
    if (esMigracionPendiente(error)) {
      return { ok: false, error: 'Falta aplicar la migración 081 en Supabase.' }
    }
    console.error('Failed to update proveedor config:', error)
    return { ok: false, error: 'No se pudo guardar la configuración.' }
  }

  return { ok: true }
}

export async function fetchConfigProcedimiento(): Promise<ConfigProcedimiento> {
  if (isDevBypassActive()) return CONFIG_PROCEDIMIENTO_DEFAULT
  const auth = await requireRole(ROUTE_PERMISSIONS.proveedores)
  if (!auth.ok) return CONFIG_PROCEDIMIENTO_DEFAULT
  const supabase = await createClient()
  return leerConfigProcedimiento(supabase)
}

/** Umbrales de selección y reevaluación (solo supervisor). */
export async function actualizarConfigProcedimiento(
  input: ConfigProcedimiento
): Promise<DesempenoResultado> {
  const valores = Object.values(input)
  if (valores.some((v) => !Number.isFinite(v) || v < 0 || v > 100)) {
    return { ok: false, error: 'Los umbrales van de 0 a 100.' }
  }
  if (input.seleccionContingencia > input.seleccionAprobado) {
    return { ok: false, error: 'El umbral de contingencia no puede ser mayor que el de aprobación.' }
  }
  if (!(input.reevExcelente > input.reevBueno && input.reevBueno > input.reevRegular)) {
    return { ok: false, error: 'Excelente debe ser mayor que Bueno, y Bueno mayor que Regular.' }
  }

  const auth = await requireRole(ROUTE_PERMISSIONS.configuracion)
  if (!auth.ok) return { ok: false, error: 'Solo el supervisor puede cambiar los umbrales.' }

  if (isDevBypassActive()) return { ok: true }

  const supabase = await createClient()
  const { error } = await supabase.from('config_app').update(procedimientoAColumnas(input)).eq('id', 1)
  if (error) {
    if (esMigracionPendiente(error)) return { ok: false, error: 'Falta aplicar la migración 084 en Supabase.' }
    console.error('Failed to update procedimiento config:', error)
    return { ok: false, error: 'No se pudieron guardar los umbrales.' }
  }
  return { ok: true }
}
