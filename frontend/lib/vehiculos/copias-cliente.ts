'use client'

import type { ResultadoCopias } from '@/lib/supabase/vehiculos-actions'

/** Pide al servidor el PDF por correo (y la copia a Sheets) sin bloquear las demás acciones. */
export async function pedirCopias(
  id: string,
  opciones?: { soloPdf?: boolean; email?: string }
): Promise<ResultadoCopias | { error: string }> {
  try {
    const resp = await fetch('/api/vehiculos/copias', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...opciones }),
      credentials: 'same-origin',
      signal: AbortSignal.timeout(150000),
    })
    const tipo = resp.headers.get('content-type') || ''
    if (!tipo.includes('application/json')) {
      return { error: resp.redirected ? 'Tu sesión expiró. Vuelve a iniciar sesión.' : `El servidor respondió ${resp.status}.` }
    }
    return (await resp.json()) as ResultadoCopias | { error: string }
  } catch (e) {
    const msg = e instanceof Error ? e.message : ''
    return {
      error: /timeout|abort/i.test(msg)
        ? 'El envío tardó demasiado. Revisa en "Mis registros" y reenvía si no llegó.'
        : 'Sin conexión con el servidor. Puedes reenviar el PDF desde "Mis registros".',
    }
  }
}
