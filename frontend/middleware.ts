import { createServerClient } from '@supabase/ssr'
import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { isDevBypassActive } from '@/lib/dev/preview-bypass'
import { getRouteKeyForPath, ROUTE_PERMISSIONS } from '@/lib/permissions/roles'
import type { Role } from '@/lib/types/database'

export async function middleware(request: NextRequest) {
  if (isDevBypassActive()) {
    return NextResponse.next()
  }

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  let user = null
  // Falla de red o del servicio al comprobar la sesión (no es que no haya sesión).
  let errorTransitorio = false
  try {
    const {
      data: { user: fetchedUser },
      error: authError,
    } = await supabase.auth.getUser()
    user = fetchedUser
    if (authError && (isAuthRetryableFetchError(authError) || (authError.status ?? 0) >= 500)) errorTransitorio = true
  } catch {
    user = null
    errorTransitorio = true
  }

  // Ingreso / salida de vehículos se llena desde el celular, a veces con mala señal:
  // ahí NO se manda a /login (se perdería lo que está en pantalla).
  // - Guardar sin sesión responde 401 en vez de redirigir; la página pide la
  //   contraseña en una ventana y reintenta. (No se deja pasar la acción: Next
  //   acepta cualquier acción del panel en cualquier ruta.)
  // - Si comprobar la sesión falla por la red, la página sigue; el layout y la
  //   página validan la sesión y el rol por su cuenta.
  const pathname = request.nextUrl.pathname
  const esVehiculos = pathname === '/vehiculos' || pathname.startsWith('/api/vehiculos/')
  const esAccion = request.method === 'POST' && (request.headers.has('next-action') || pathname.startsWith('/api/'))
  const tieneCookieSesion = request.cookies.getAll().some((c) => c.name.startsWith('sb-') && c.name.includes('auth-token'))
  if (!user && esVehiculos) {
    if (esAccion) {
      return NextResponse.json({ ok: false, error: 'Sesión expirada. Vuelve a iniciar sesión.' }, { status: 401 })
    }
    if (errorTransitorio && tieneCookieSesion) return supabaseResponse
  }

  const isLoginPage = request.nextUrl.pathname === '/login'
  const isEstablecerPasswordPage = request.nextUrl.pathname === '/establecer-password'
  const isRecuperarPasswordPage = request.nextUrl.pathname === '/recuperar-password'
  const isAuthCallback = request.nextUrl.pathname.startsWith('/auth/callback')
  const isPublicAuthPage =
    isLoginPage || isEstablecerPasswordPage || isRecuperarPasswordPage || isAuthCallback
  const isPlantaKiosk =
    request.nextUrl.pathname === '/planta' || request.nextUrl.pathname.startsWith('/planta/')

  if (!user && !isPublicAuthPage && !isPlantaKiosk) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }

  if (user && (isLoginPage || isRecuperarPasswordPage)) {
    const url = request.nextUrl.clone()
    try {
      const { data: profile } = await supabase
        .from('profiles')
        .select('rol')
        .eq('id', user.id)
        .single<{ rol: Role }>()
      url.pathname = profile?.rol === 'lectura' ? '/visualizacion' : '/'
    } catch {
      url.pathname = '/'
    }
    return NextResponse.redirect(url)
  }

  if (user) {
    const routeKey = getRouteKeyForPath(request.nextUrl.pathname)

    if (routeKey) {
      try {
        const { data: profile, error } = await supabase
          .from('profiles')
          .select('rol, activo')
          .eq('id', user.id)
          .single<{ rol: Role; activo: boolean }>()

        // Error de red al leer el perfil en vehículos: la página valida el rol por su cuenta.
        if (error && esVehiculos && error.code !== 'PGRST116') return supabaseResponse

        const permitido =
          !error && !!profile && profile.activo && ROUTE_PERMISSIONS[routeKey].includes(profile.rol)

        if (profile && profile.rol === 'lectura' && routeKey === 'dashboard') {
          const url = request.nextUrl.clone()
          url.pathname = '/visualizacion'
          return NextResponse.redirect(url)
        }

        if (!permitido) {
          const url = request.nextUrl.clone()
          url.pathname = '/acceso-denegado'
          return NextResponse.redirect(url)
        }
      } catch {
        if (esVehiculos) return supabaseResponse
        const url = request.nextUrl.clone()
        url.pathname = '/login'
        url.searchParams.set('error', 'servicio-no-disponible')
        return NextResponse.redirect(url)
      }
    }
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
