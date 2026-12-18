import { RoleGuard } from '@/components/shared/RoleGuard'
import { AbrirModoPlantaButton } from '@/components/dashboard/AbrirModoPlantaButton'
import { ComprasTable } from '@/components/compras/ComprasTable'
import { RequisicionesPanel } from '@/components/compras/RequisicionesPanel'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { SiigoCatalogoDiferencias } from '@/components/compras/SiigoCatalogoDiferencias'
import { ROUTE_PERMISSIONS } from '@/lib/permissions/roles'
import { getCurrentProfile } from '@/lib/supabase/get-current-profile'
import type { FiltroCompras } from '@/components/compras/ResumenCompras'
import { fetchSiigoCatalogoEstado } from '@/lib/supabase/siigo-catalogo-actions'

/** Filtros que se pueden abrir con un enlace, p. ej. /compras?filtro=porfirmar. */
const FILTROS_URL: FiltroCompras[] = ['proceso', 'vencidas', 'porfirmar', 'parciales', 'finalizadas', 'canceladas']

interface ComprasPageProps {
  searchParams: Promise<{ producto?: string; nombre?: string; vista?: string; filtro?: string }>
}

export default function ComprasPage({ searchParams }: ComprasPageProps) {
  return (
    <RoleGuard allowed={ROUTE_PERMISSIONS.compras}>
      <ComprasContent searchParams={searchParams} />
    </RoleGuard>
  )
}

async function ComprasContent({ searchParams }: ComprasPageProps) {
  const [params, result] = await Promise.all([searchParams, getCurrentProfile()])
  const productoInicial =
    params.producto?.trim()
      ? {
          codigo: params.producto.trim(),
          nombre: params.nombre?.trim() || params.producto.trim(),
        }
      : null
  const puedeGestionarSiigo =
    result.status === 'authenticated' &&
    (result.profile.rol === 'supervisor' || result.profile.rol === 'compras')

  const puedeFirmar = result.status === 'authenticated' && result.profile.rol === 'supervisor'
  const puedeVerProveedores =
    result.status === 'authenticated' && ROUTE_PERMISSIONS.proveedores.includes(result.profile.rol)

  const catalogoSiigo = puedeGestionarSiigo ? await fetchSiigoCatalogoEstado() : null

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Compras — pedidos</h1>
          <p className="text-sm text-muted-foreground">
            Sube la orden de compra que genera Siigo (PDF) para visualizarla aquí; el administrador la
            firma y se avisa por correo. También puedes registrar entregas parciales por cantidad.
          </p>
        </div>
        {puedeGestionarSiigo && <AbrirModoPlantaButton tipo="compras" />}
      </div>
      <Tabs defaultValue={params.vista === 'requisiciones' ? 'requisiciones' : 'ordenes'} className="gap-4">
        <TabsList variant="line">
          <TabsTrigger value="ordenes">Órdenes de compra</TabsTrigger>
          <TabsTrigger value="requisiciones">Requisiciones</TabsTrigger>
        </TabsList>
        <TabsContent value="ordenes" className="space-y-4">
          <ComprasTable
            filtroInicial={FILTROS_URL.includes(params.filtro as FiltroCompras) ? (params.filtro as FiltroCompras) : 'todas'}
            productoInicial={productoInicial}
            puedeGestionarSiigo={puedeGestionarSiigo}
            puedeFirmar={puedeFirmar}
            puedeVerProveedores={puedeVerProveedores}
          />
          {catalogoSiigo && <SiigoCatalogoDiferencias estado={catalogoSiigo} />}
        </TabsContent>
        <TabsContent value="requisiciones">
          {result.status === 'authenticated' ? (
            <RequisicionesPanel rol={result.profile.rol} usuarioId={result.profile.id} />
          ) : (
            <RequisicionesPanel rol="lectura" usuarioId={null} />
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}
