-- 084: Compras y Proveedores alineados con el Procedimiento de Compras y Almacén v8 (sept. 2026,
-- ISO 9001:2015 numerales 6.1 y 8.4) y sus formatos.
--
-- 1) Verificación al recibir (formato Verificación de MP - Productos, FACP-05): cada recepción
--    guarda la cantidad rechazada, el número de factura, quién verificó y la observación. Un
--    rechazo suma una devolución al desempeño del proveedor en esa orden (control compras).
-- 2) Proveedores: tipo A (crítico), B (ocasional) o C (no crítico), datos del registro FACP-01,
--    fechas de los documentos legales y revisión de antecedentes (Contraloría / Procuraduría).
-- 3) Selección (numeral 7.5): tipo de proveedor a seleccionar, antecedentes de cada candidato y
--    umbrales del procedimiento: 70 % aprobado e incluido en el listado; 40 % contingencia.
-- 4) Reevaluación (formato FACP-02): clasificación Excelente / Bueno / Regular / Deficiente con
--    su acción a seguir. Umbrales del procedimiento: 90, 79 y 50.
-- 5) Requisición de bienes y servicios: la pide el almacén o la estación, la aprueba Producción
--    (en el procedimiento, el Coordinador de Planta) y Compras la convierte en orden de compra.

begin;

-- ===================== 1) verificación al recibir =====================
alter table orden_compra_recepciones
  add column if not exists cantidad_rechazada numeric not null default 0,
  add column if not exists numero_factura     text,
  add column if not exists observacion        text,
  add column if not exists verifico_nombre    text;

-- Ahora una entrega puede venir toda rechazada (aceptada = 0).
alter table orden_compra_recepciones drop constraint if exists orden_compra_recepciones_cantidad_check;
alter table orden_compra_recepciones drop constraint if exists oc_recepciones_cantidades_check;
alter table orden_compra_recepciones
  add constraint oc_recepciones_cantidades_check
  check (cantidad >= 0 and cantidad_rechazada >= 0 and (cantidad > 0 or cantidad_rechazada > 0));

-- Un rechazo cuenta como devolución en el desempeño del proveedor de esa línea y esa orden.
create or replace function fn_oc_recepcion_devolucion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(new.cantidad_rechazada, 0) <= 0 then
    return new;
  end if;

  update proveedor_desempeno d
  set devoluciones = d.devoluciones + 1,
      devoluciones_detalle = concat_ws(
        E'\n',
        nullif(d.devoluciones_detalle, ''),
        to_char(now() at time zone 'America/Bogota', 'YYYY-MM-DD') || ': rechazadas '
          || trim(to_char(new.cantidad_rechazada, 'FM999999990.##')) || ' de ' || new.codigo_producto
          || coalesce(' — ' || nullif(trim(new.observacion), ''), '')
      ),
      factura_remision = coalesce(d.factura_remision, nullif(trim(new.numero_factura), ''))
  from orden_compra_items i
  join proveedores p on p.nit_normalizado = i.proveedor_nit_normalizado
  where i.id = new.item_id
    and d.proveedor_id = p.id
    and d.orden_id = new.orden_id;

  return new;
end;
$$;

drop trigger if exists trg_oc_recepcion_devolucion on orden_compra_recepciones;
create trigger trg_oc_recepcion_devolucion
  after insert on orden_compra_recepciones
  for each row execute function fn_oc_recepcion_devolucion();

-- ===================== 2) proveedores: tipo, registro y documentos =====================
alter table proveedores
  add column if not exists tipo                      text check (tipo in ('A', 'B', 'C')),
  add column if not exists tipo_persona              text check (tipo_persona in ('natural', 'juridica')),
  add column if not exists ciudad                    text,
  add column if not exists representante_legal       text,
  add column if not exists producto_servicio         text,
  -- Fecha de cada documento: {"rut": "2026-09-16", "camara": "...", "bancaria": "...", "cedula": "..."}
  add column if not exists documentos                jsonb not null default '{}'::jsonb,
  add column if not exists antecedentes_revisados_at date,
  add column if not exists antecedentes_ok           boolean;

-- ===================== 3) selección =====================
alter table proveedor_selecciones
  add column if not exists tipo_proveedor text check (tipo_proveedor in ('A', 'B', 'C'));

alter table proveedor_seleccion_candidatos
  add column if not exists antecedentes text check (antecedentes in ('sin', 'con'));

alter table config_app
  add column if not exists proveedor_seleccion_aprobado integer not null default 70
    check (proveedor_seleccion_aprobado between 0 and 100),
  add column if not exists proveedor_seleccion_contingencia integer not null default 40
    check (proveedor_seleccion_contingencia between 0 and 100),
  -- 4) reevaluación FACP-02: desde cuántos puntos es Excelente, Bueno y Regular (menos es Deficiente).
  add column if not exists proveedor_reev_excelente integer not null default 90
    check (proveedor_reev_excelente between 0 and 100),
  add column if not exists proveedor_reev_bueno integer not null default 79
    check (proveedor_reev_bueno between 0 and 100),
  add column if not exists proveedor_reev_regular integer not null default 50
    check (proveedor_reev_regular between 0 and 100);

-- El "aprobado" del desempeño pasa del 85 % de antes al Bueno del procedimiento (79).
alter table config_app alter column proveedor_umbral_aprobacion set default 79;
update config_app set proveedor_umbral_aprobacion = 79 where proveedor_umbral_aprobacion = 85;

-- ===================== 4) reevaluación =====================
alter table proveedor_reevaluaciones
  add column if not exists clasificacion text check (clasificacion in ('excelente', 'bueno', 'regular', 'deficiente')),
  add column if not exists accion        text;

-- ===================== 5) requisiciones =====================
create table if not exists requisiciones (
  id                  bigint generated always as identity primary key,
  tipo                text not null default 'bien' check (tipo in ('bien', 'servicio')),
  servicio_tipo       text check (servicio_tipo in ('mantenimiento', 'arreglos_locativos', 'recoleccion_residuos', 'otro')),
  servicio_otro       text,
  destino             text not null default 'compras' check (destino in ('compras', 'almacen')),
  proceso             text,
  justificacion       text,
  observaciones       text,
  estado              text not null default 'pendiente'
                        check (estado in ('pendiente', 'aprobada', 'rechazada', 'en_compra')),
  solicitante_id      uuid not null default auth.uid() references auth.users(id),
  solicitante_nombre  text,
  resuelta_por        uuid references auth.users(id),
  resuelta_por_nombre text,
  resuelta_at         timestamptz,
  motivo_rechazo      text,
  orden_id            bigint references ordenes_compra(id) on delete set null,
  vinculada_at        timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists idx_requisiciones_estado on requisiciones (estado, created_at desc);
create index if not exists idx_requisiciones_orden on requisiciones (orden_id);

create table if not exists requisicion_items (
  id               bigint generated always as identity primary key,
  requisicion_id   bigint not null references requisiciones(id) on delete cascade,
  elemento         text not null check (length(trim(elemento)) >= 1),
  especificaciones text,
  unidad           text,
  cantidad         numeric not null check (cantidad > 0),
  codigo_producto  text,
  orden            smallint not null default 1
);

create index if not exists idx_requisicion_items on requisicion_items (requisicion_id, orden);

-- Nombre del solicitante y fecha de cambio se llenan solos.
create or replace function fn_requisicion_autor()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.solicitante_id := coalesce(auth.uid(), new.solicitante_id);
    new.solicitante_nombre := coalesce(
      (select coalesce(nullif(trim(p.firma_nombre), ''), p.nombre) from profiles p where p.id = new.solicitante_id),
      new.solicitante_nombre
    );
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_requisicion_autor on requisiciones;
create trigger trg_requisicion_autor
  before insert or update on requisiciones
  for each row execute function fn_requisicion_autor();

alter table requisiciones enable row level security;
alter table requisicion_items enable row level security;

drop policy if exists requisiciones_select on requisiciones;
create policy requisiciones_select on requisiciones
  for select using (get_user_rol() is not null);

drop policy if exists requisiciones_insert on requisiciones;
create policy requisiciones_insert on requisiciones
  for insert with check (
    get_user_rol() in ('supervisor', 'compras', 'produccion', 'metalmecanica', 'instalacion')
    and estado = 'pendiente'
  );

-- Solo quien la pidió (o el supervisor) la borra, y solo mientras está pendiente.
drop policy if exists requisiciones_delete on requisiciones;
create policy requisiciones_delete on requisiciones
  for delete using (
    estado = 'pendiente' and (solicitante_id = auth.uid() or get_user_rol() = 'supervisor')
  );

drop policy if exists requisicion_items_select on requisicion_items;
create policy requisicion_items_select on requisicion_items
  for select using (get_user_rol() is not null);

drop policy if exists requisicion_items_insert on requisicion_items;
create policy requisicion_items_insert on requisicion_items
  for insert with check (
    exists (
      select 1 from requisiciones r
      where r.id = requisicion_id
        and r.estado = 'pendiente'
        and (r.solicitante_id = auth.uid() or get_user_rol() = 'supervisor')
    )
  );

revoke all on requisiciones, requisicion_items from anon;
grant select, insert, delete on requisiciones to authenticated;
grant select, insert on requisicion_items to authenticated;
grant all on requisiciones, requisicion_items to service_role;

-- Aprobar o rechazar: Producción (el Coordinador de Planta del procedimiento) o el supervisor.
create or replace function rpc_resolver_requisicion(
  p_id      bigint,
  p_aprobar boolean,
  p_motivo  text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req    requisiciones%rowtype;
  v_nombre text;
begin
  if coalesce(get_user_rol(), '') not in ('produccion', 'supervisor') then
    raise exception 'Solo Producción o el supervisor aprueban requisiciones';
  end if;

  select * into v_req from requisiciones where id = p_id for update;
  if not found then
    raise exception 'La requisición % no existe', p_id;
  end if;
  if v_req.estado <> 'pendiente' then
    raise exception 'La requisición % ya fue resuelta', p_id;
  end if;
  if not p_aprobar and nullif(trim(coalesce(p_motivo, '')), '') is null then
    raise exception 'Escribe el motivo del rechazo';
  end if;

  select coalesce(nullif(trim(firma_nombre), ''), nombre) into v_nombre from profiles where id = auth.uid();

  update requisiciones
  set estado = case when p_aprobar then 'aprobada' else 'rechazada' end,
      resuelta_por = auth.uid(),
      resuelta_por_nombre = v_nombre,
      resuelta_at = now(),
      motivo_rechazo = case when p_aprobar then null else trim(p_motivo) end
  where id = p_id;

  if p_aprobar then
    perform fn_crear_notificacion(
      p_tipo => 'requisicion', p_titulo => 'Requisición aprobada',
      p_mensaje => 'La requisición N° ' || p_id || ' fue aprobada y está lista para comprar.',
      p_enlace => '/compras?vista=requisiciones', p_rol_destino => 'compras');
  else
    perform fn_crear_notificacion(
      p_tipo => 'requisicion', p_titulo => 'Requisición rechazada',
      p_mensaje => 'La requisición N° ' || p_id || ' fue rechazada: ' || trim(p_motivo),
      p_enlace => '/compras?vista=requisiciones', p_usuario_destino => v_req.solicitante_id);
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

-- Compras la convierte en orden de compra (queda enlazada para la trazabilidad).
create or replace function rpc_vincular_requisicion_oc(p_id bigint, p_orden_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req requisiciones%rowtype;
begin
  if coalesce(get_user_rol(), '') not in ('compras', 'supervisor') then
    raise exception 'Solo Compras o el supervisor vinculan requisiciones con órdenes de compra';
  end if;

  select * into v_req from requisiciones where id = p_id for update;
  if not found then
    raise exception 'La requisición % no existe', p_id;
  end if;
  if v_req.estado not in ('aprobada', 'en_compra') then
    raise exception 'La requisición % no está aprobada', p_id;
  end if;
  if not exists (select 1 from ordenes_compra where id = p_orden_id) then
    raise exception 'La orden de compra % no existe', p_orden_id;
  end if;

  update requisiciones
  set orden_id = p_orden_id, estado = 'en_compra', vinculada_at = coalesce(vinculada_at, now())
  where id = p_id;

  return jsonb_build_object('ok', true);
end;
$$;

-- Aviso a Producción cuando llega una requisición nueva.
create or replace function fn_requisicion_nueva_aviso()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform fn_crear_notificacion(
    p_tipo => 'requisicion', p_titulo => 'Requisición por aprobar',
    p_mensaje => 'Requisición N° ' || new.id || ' de ' || coalesce(new.solicitante_nombre, 'un usuario')
                 || coalesce(' (' || nullif(trim(new.proceso), '') || ')', '') || ' espera aprobación.',
    p_enlace => '/compras?vista=requisiciones', p_rol_destino => 'produccion');
  return new;
end;
$$;

drop trigger if exists trg_requisicion_nueva_aviso on requisiciones;
create trigger trg_requisicion_nueva_aviso
  after insert on requisiciones
  for each row execute function fn_requisicion_nueva_aviso();

revoke all on function rpc_resolver_requisicion(bigint, boolean, text) from public, anon;
revoke all on function rpc_vincular_requisicion_oc(bigint, bigint) from public, anon;
grant execute on function rpc_resolver_requisicion(bigint, boolean, text) to authenticated;
grant execute on function rpc_vincular_requisicion_oc(bigint, bigint) to authenticated;

commit;
