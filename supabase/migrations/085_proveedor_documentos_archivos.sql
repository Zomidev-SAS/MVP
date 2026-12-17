-- 085: los documentos del registro del proveedor (FACP-01) se suben como archivo.
--
-- RUT, cámara de comercio, certificación bancaria y cédula se guardan en el bucket privado
-- 'proveedores-documentos' (PDF o imagen, hasta 10 MB), en la carpeta <id del proveedor>/.
-- En proveedores.documentos queda, por cada uno: {"path", "nombre", "subido_at", "subido_por"}.
-- Los ven y los suben los roles de la sección Proveedores; borrar o reemplazar también.

begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'proveedores-documentos',
  'proveedores-documentos',
  false,
  10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists prov_docs_select on storage.objects;
create policy prov_docs_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'proveedores-documentos'
    and public.get_user_rol() in ('supervisor', 'comercial', 'compras', 'auditoria')
  );

drop policy if exists prov_docs_insert on storage.objects;
create policy prov_docs_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'proveedores-documentos'
    and public.get_user_rol() in ('supervisor', 'comercial', 'compras', 'auditoria')
  );

drop policy if exists prov_docs_delete on storage.objects;
create policy prov_docs_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'proveedores-documentos'
    and public.get_user_rol() in ('supervisor', 'comercial', 'compras', 'auditoria')
  );

-- Lo que se alcanzó a guardar como fecha (versión anterior) no es un archivo: se limpia.
update proveedores
set documentos = coalesce((
  select jsonb_object_agg(k, v)
  from jsonb_each(documentos) as e(k, v)
  where jsonb_typeof(v) = 'object'
), '{}'::jsonb)
where exists (select 1 from jsonb_each(documentos) as e(k, v) where jsonb_typeof(v) <> 'object');

commit;
