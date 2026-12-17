import { RoleGuard } from '@/components/shared/RoleGuard'
import { ErrorState } from '@/components/shared/ErrorState'
import { ROUTE_PERMISSIONS } from '@/lib/permissions/roles'
import { obtenerContextoVehiculos } from '@/lib/supabase/vehiculos-actions'
import { VehiculosApp } from '@/components/vehiculos/VehiculosApp'

export const dynamic = 'force-dynamic'

export default async function VehiculosPage() {
  const r = await obtenerContextoVehiculos()
  return (
    <RoleGuard allowed={ROUTE_PERMISSIONS.vehiculos}>
      {r.ok ? <VehiculosApp ctx={r.contexto} /> : <ErrorState message={r.error} />}
    </RoleGuard>
  )
}
