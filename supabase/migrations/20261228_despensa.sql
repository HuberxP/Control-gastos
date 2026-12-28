-- Despensa, recetas, lista de mercado y consultas de precios (ESX).
-- Solo crea cuatro tablas y cuatro funciones nuevas; no toca movimientos, cuentas ni permisos existentes.
-- Las cantidades se guardan siempre en g, ml o unidad; la app convierte kilos, libras y litros.
-- cantidad null = "hay, sin medir". Reversible con 20261228_despensa_revertir.sql (borra lo guardado en estas tablas).

-- Nombre comparable: sin mayúsculas, tildes ni espacios sobrantes. Igual que clave() en src/lib/mercado.js.
create function public.clave_producto(p text) returns text
language sql immutable set search_path to '' as $$
  select translate(lower(regexp_replace(btrim(p), '\s+', ' ', 'g')), 'áéíóúü', 'aeiouu')
$$;

create table public.despensa (
  id bigint generated always as identity primary key,
  nombre text not null check (length(btrim(nombre)) between 1 and 80),
  clave text generated always as (public.clave_producto(nombre)) stored unique,
  cantidad numeric check (cantidad > 0),
  unidad text not null default 'unidad' check (unidad in ('g', 'ml', 'unidad')),
  vence date,
  creado timestamptz not null default now()
);

create table public.recetas (
  id bigint generated always as identity primary key,
  creado timestamptz not null default now(),
  modo text not null check (modo in ('ahorro', 'libre')),
  nombre text not null,
  datos jsonb not null -- porciones, minutos, ingredientes, pasos y consejo
);

create table public.mercado (
  id bigint generated always as identity primary key,
  nombre text not null check (length(btrim(nombre)) between 1 and 80),
  clave text generated always as (public.clave_producto(nombre)) stored unique,
  cantidad numeric check (cantidad > 0),
  unidad text not null default 'unidad' check (unidad in ('g', 'ml', 'unidad')),
  comprado boolean not null default false,
  creado timestamptz not null default now()
);

-- Historial: cada consulta de precios queda guardada para no volver a gastar tokens y para comparar después.
create table public.consultas_precios (
  id bigint generated always as identity primary key,
  consultado timestamptz not null default now(),
  clave text not null,
  ciudad text not null default '',
  resultados jsonb not null default '[]' -- [{tienda, presentacion, contenido, unidad, precio, url}]
);
create index consultas_precios_clave on public.consultas_precios (clave, ciudad, consultado desc);

-- Suma cantidades solo si están en la misma unidad y ambas se conocen; si no, queda "sin medir".
create function public.agregar_despensa(p_items jsonb) returns void
language sql set search_path to '' as $$
  insert into public.despensa as d (nombre, cantidad, unidad, vence)
  select min(btrim(i.nombre)), case when count(distinct i.unidad) <= 1 and count(i.cantidad) = count(*) then sum(i.cantidad) end, coalesce(min(i.unidad), 'unidad'), min(i.vence)
    from jsonb_to_recordset(p_items) as i(nombre text, cantidad numeric, unidad text, vence date) group by public.clave_producto(i.nombre)
  on conflict (clave) do update set
    cantidad = case when d.unidad = excluded.unidad then d.cantidad + excluded.cantidad end,
    vence = least(d.vence, excluded.vence)
$$;

create function public.agregar_mercado(p_items jsonb) returns void
language sql set search_path to '' as $$
  insert into public.mercado as m (nombre, cantidad, unidad)
  select min(btrim(i.nombre)), case when count(distinct i.unidad) <= 1 and count(i.cantidad) = count(*) then sum(i.cantidad) end, coalesce(min(i.unidad), 'unidad')
    from jsonb_to_recordset(p_items) as i(nombre text, cantidad numeric, unidad text) group by public.clave_producto(i.nombre)
  on conflict (clave) do update set
    cantidad = case when m.comprado then excluded.cantidad when m.unidad = excluded.unidad then m.cantidad + excluded.cantidad end,
    unidad = case when m.comprado then excluded.unidad else m.unidad end,
    comprado = false
$$;

-- Pasa lo comprado a la despensa y lo quita de la lista, todo o nada.
create function public.guardar_compras() returns integer
language plpgsql set search_path to '' as $$
declare v_items jsonb; n integer;
begin
  with b as (delete from public.mercado where comprado returning nombre, cantidad, unidad)
  select jsonb_agg(to_jsonb(b)), count(*) into v_items, n from b;
  if n > 0 then perform public.agregar_despensa(v_items); end if;
  return n;
end $$;

-- Seguridad: mismo esquema que el resto (RLS + es_propietario), sin acceso para anon.
-- Las funciones corren con los permisos de quien las llama, así que también pasan por RLS.
alter table public.despensa enable row level security;
alter table public.recetas enable row level security;
alter table public.mercado enable row level security;
alter table public.consultas_precios enable row level security;
create policy propietario_todo on public.despensa for all to authenticated using ((select public.es_propietario())) with check ((select public.es_propietario()));
create policy propietario_todo on public.recetas for all to authenticated using ((select public.es_propietario())) with check ((select public.es_propietario()));
create policy propietario_todo on public.mercado for all to authenticated using ((select public.es_propietario())) with check ((select public.es_propietario()));
create policy propietario_todo on public.consultas_precios for all to authenticated using ((select public.es_propietario())) with check ((select public.es_propietario()));
revoke all on public.despensa, public.recetas, public.mercado, public.consultas_precios from anon, public;
grant select, insert, update, delete on public.despensa, public.recetas, public.mercado, public.consultas_precios to authenticated;
revoke all on function public.clave_producto(text), public.agregar_despensa(jsonb), public.agregar_mercado(jsonb), public.guardar_compras() from public, anon;
grant execute on function public.clave_producto(text), public.agregar_despensa(jsonb), public.agregar_mercado(jsonb), public.guardar_compras() to authenticated, service_role;
