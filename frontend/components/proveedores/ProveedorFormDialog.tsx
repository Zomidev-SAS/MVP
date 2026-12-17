'use client'

import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { actualizarProveedor, crearProveedor } from '@/lib/supabase/proveedores-actions'
import {
  guardarProveedorSchema,
  type GuardarProveedorInput,
  type Proveedor,
} from '@/lib/types/proveedor'
import { FileUp, Trash2 } from 'lucide-react'
import {
  DOCUMENTOS,
  TIPOS_PROVEEDOR,
  documentoSubido,
  documentosRequeridos,
  type ClaveDocumento,
  type DocumentosProveedor,
  type TipoPersona,
} from '@/lib/proveedores/registro'
import {
  quitarDocumentoProveedor,
  subirDocumentoProveedor,
  urlDocumentoProveedor,
} from '@/lib/supabase/proveedor-documentos-actions'

const SELECT_CLASS =
  'h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

interface ProveedorFormDialogProps {
  abierto: boolean
  onOpenChange: (abierto: boolean) => void
  /** Proveedor a editar; null para crear uno nuevo. */
  proveedor: Proveedor | null
  onGuardado: () => void
}

function valoresIniciales(proveedor: Proveedor | null): GuardarProveedorInput {
  return {
    nit: proveedor?.nit ?? '',
    nombre: proveedor?.nombre ?? '',
    email: proveedor?.email ?? '',
    telefono: proveedor?.telefono ?? '',
    contacto: proveedor?.contacto ?? '',
    notas: proveedor?.notas ?? '',
    tipo: proveedor?.tipo ?? '',
    tipo_persona: proveedor?.tipo_persona ?? '',
    ciudad: proveedor?.ciudad ?? '',
    representante_legal: proveedor?.representante_legal ?? '',
    producto_servicio: proveedor?.producto_servicio ?? '',
    antecedentes:
      proveedor?.antecedentes_ok == null ? '' : proveedor.antecedentes_ok ? 'sin' : 'con',
    antecedentes_fecha: proveedor?.antecedentes_revisados_at ?? '',
  }
}


export function ProveedorFormDialog({
  abierto,
  onOpenChange,
  proveedor,
  onGuardado,
}: ProveedorFormDialogProps) {
  const esEdicion = proveedor !== null

  const form = useForm<GuardarProveedorInput>({
    resolver: zodResolver(guardarProveedorSchema),
    defaultValues: valoresIniciales(proveedor),
  })

  useEffect(() => {
    if (abierto) form.reset(valoresIniciales(proveedor))
  }, [abierto, proveedor, form])

  const tipoElegido = form.watch('tipo')
  const personaElegida = form.watch('tipo_persona')

  async function onSubmit(datos: GuardarProveedorInput) {
    const resultado = esEdicion
      ? await actualizarProveedor(proveedor.id, datos)
      : await crearProveedor(datos)

    if (resultado.ok) {
      toast.success(esEdicion ? 'Proveedor actualizado.' : 'Proveedor creado.')
      onOpenChange(false)
      onGuardado()
    } else {
      toast.error(resultado.error)
    }
  }

  return (
    <Dialog open={abierto} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{esEdicion ? 'Editar proveedor' : 'Nuevo proveedor'}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_2fr]">
              <FormField
                control={form.control}
                name="nit"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>NIT</FormLabel>
                    <FormControl>
                      <Input placeholder="890.903.938-8" inputMode="numeric" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="nombre"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nombre</FormLabel>
                    <FormControl>
                      <Input placeholder="Razón social del proveedor" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Correo</FormLabel>
                    <FormControl>
                      <Input type="email" placeholder="ventas@proveedor.com" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="telefono"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Teléfono</FormLabel>
                    <FormControl>
                      <Input type="tel" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="contacto"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Persona de contacto</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Clasificación y registro FACP-01 (Procedimiento de Compras y Almacén, 7.2 a 7.5) */}
            <fieldset className="space-y-3 rounded-lg border p-3">
              <legend className="px-1 text-sm font-semibold">Clasificación y registro</legend>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="tipo"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Tipo de proveedor</FormLabel>
                      <FormControl>
                        <select className={SELECT_CLASS} {...field}>
                          <option value="">Sin clasificar</option>
                          {TIPOS_PROVEEDOR.map((t) => (
                            <option key={t.valor} value={t.valor}>
                              {t.etiqueta}
                            </option>
                          ))}
                        </select>
                      </FormControl>
                      <p className="text-xs text-muted-foreground">
                        {TIPOS_PROVEEDOR.find((t) => t.valor === tipoElegido)?.detalle ??
                          'A: crítico · B: ocasional · C: no crítico (papelería, aseo, oficina).'}
                      </p>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="producto_servicio"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Producto o servicio</FormLabel>
                      <FormControl>
                        <Input placeholder="Ej. Tubería, servicio de inyección" {...field} />
                      </FormControl>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="tipo_persona"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Persona</FormLabel>
                      <FormControl>
                        <select className={SELECT_CLASS} {...field}>
                          <option value="">Sin indicar</option>
                          <option value="juridica">Jurídica</option>
                          <option value="natural">Natural</option>
                        </select>
                      </FormControl>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="ciudad"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Ciudad</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="representante_legal"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel>Representante legal</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                    </FormItem>
                  )}
                />
              </div>

              <DocumentosArchivos proveedor={proveedor} tipoPersona={personaElegida || null} onCambio={onGuardado} />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="antecedentes"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Antecedentes (Contraloría / Procuraduría)</FormLabel>
                      <FormControl>
                        <select className={SELECT_CLASS} {...field}>
                          <option value="">Sin revisar</option>
                          <option value="sin">Sin antecedentes</option>
                          <option value="con">Con antecedentes: rechazado</option>
                        </select>
                      </FormControl>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="antecedentes_fecha"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Fecha de la consulta</FormLabel>
                      <FormControl>
                        <Input type="date" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </fieldset>

            <FormField
              control={form.control}
              name="notas"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notas</FormLabel>
                  <FormControl>
                    <Textarea rows={3} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting
                ? 'Guardando...'
                : esEdicion
                  ? 'Guardar cambios'
                  : 'Crear proveedor'}
            </Button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Documentos del registro FACP-01 como archivos (PDF o imagen): se suben al momento, uno por uno.
 * Para un proveedor nuevo se piden después de crearlo.
 */
function DocumentosArchivos({
  proveedor,
  tipoPersona,
  onCambio,
}: {
  proveedor: Proveedor | null
  tipoPersona: TipoPersona | null
  onCambio: () => void
}) {
  const [documentos, setDocumentos] = useState<DocumentosProveedor>(proveedor?.documentos ?? {})
  const [ocupado, setOcupado] = useState<ClaveDocumento | null>(null)
  const entradas = useRef<Partial<Record<ClaveDocumento, HTMLInputElement | null>>>({})

  if (!proveedor) {
    return (
      <p className="text-sm text-muted-foreground">
        Documentos (RUT, cámara de comercio, certificación bancaria y cédula): guarda el proveedor y vuelve a
        abrirlo para subirlos.
      </p>
    )
  }
  const id = proveedor.id

  async function subir(clave: ClaveDocumento, archivo: File | undefined) {
    if (!archivo) return
    setOcupado(clave)
    const datos = new FormData()
    datos.set('proveedorId', String(id))
    datos.set('clave', clave)
    datos.set('archivo', archivo)
    try {
      const res = await subirDocumentoProveedor(datos)
      if (res.ok) {
        setDocumentos(res.documentos)
        toast.success('Documento subido.')
        onCambio()
      } else {
        toast.error(res.error)
      }
    } catch (error) {
      console.error('Failed to upload proveedor document:', error)
      toast.error('No se pudo subir el archivo. Revisa la conexión e inténtalo de nuevo.')
    } finally {
      setOcupado(null)
    }
  }

  async function ver(clave: ClaveDocumento) {
    const res = await urlDocumentoProveedor(id, clave)
    if (res.ok) window.open(res.url, '_blank', 'noopener')
    else toast.error(res.error)
  }

  async function quitar(clave: ClaveDocumento) {
    setOcupado(clave)
    const res = await quitarDocumentoProveedor(id, clave)
    setOcupado(null)
    if (res.ok) {
      setDocumentos(res.documentos)
      toast.success('Documento quitado.')
      onCambio()
    } else {
      toast.error(res.error)
    }
  }

  const requeridos = documentosRequeridos(tipoPersona)

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Documentos (PDF o imagen, hasta 5 MB)</p>
      <ul className="space-y-2">
        {DOCUMENTOS.filter((d) => requeridos.includes(d.clave)).map((d) => {
          const doc = documentoSubido(documentos, d.clave)
          return (
            <li key={d.clave} className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{d.etiqueta}</span>
                {doc ? (
                  <button
                    type="button"
                    onClick={() => ver(d.clave)}
                    className="block truncate text-xs text-primary underline-offset-2 hover:underline"
                  >
                    {doc.nombre} · subido{' '}
                    {new Date(doc.subido_at).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })}
                  </button>
                ) : (
                  <span className="block text-xs text-muted-foreground">Sin subir</span>
                )}
              </span>
              <input
                ref={(el) => {
                  entradas.current[d.clave] = el
                }}
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png"
                className="hidden"
                onChange={(e) => {
                  const archivo = e.target.files?.[0]
                  e.target.value = ''
                  void subir(d.clave, archivo)
                }}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={ocupado !== null}
                onClick={() => entradas.current[d.clave]?.click()}
              >
                <FileUp className="mr-1 h-3.5 w-3.5" />
                {ocupado === d.clave ? 'Subiendo…' : doc ? 'Reemplazar' : 'Subir archivo'}
              </Button>
              {doc && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={`Quitar ${d.etiqueta}`}
                  disabled={ocupado !== null}
                  onClick={() => quitar(d.clave)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
