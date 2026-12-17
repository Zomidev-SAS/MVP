import { NextResponse } from 'next/server'
import { enviarCopias } from '@/lib/supabase/vehiculos-actions'

/*
 * PDF por correo + copia a Google Sheets de un formulario ya guardado.
 * Va por ruta (no Server Action) porque las acciones se ejecutan en fila: un PDF
 * que tarda no debe bloquear el siguiente guardado ni la recarga de la lista.
 * La sesión y los permisos se validan dentro de enviarCopias.
 */
export async function POST(request: Request) {
  // Solo JSON del mismo sitio (un formulario de otro sitio no puede enviar este tipo sin preflight).
  if (!(request.headers.get('content-type') || '').includes('application/json')) {
    return NextResponse.json({ error: 'Solicitud no válida.' }, { status: 415 })
  }
  const origin = request.headers.get('origin')
  if (origin) {
    const host = request.headers.get('x-forwarded-host') || request.headers.get('host')
    try {
      if (new URL(origin).host !== host) return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 })
    } catch {
      return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 })
    }
  }

  let body: { id?: unknown; soloPdf?: unknown; email?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Solicitud no válida.' }, { status: 400 })
  }
  const id = typeof body.id === 'string' ? body.id : ''
  if (!id) return NextResponse.json({ error: 'Falta el formulario.' }, { status: 400 })

  const r = await enviarCopias(id, {
    soloPdf: body.soloPdf === true,
    email: typeof body.email === 'string' ? body.email : undefined,
  })
  return NextResponse.json(r, { status: 'error' in r ? 400 : 200 })
}
