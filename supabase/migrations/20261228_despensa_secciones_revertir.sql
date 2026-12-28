-- Revierte 20261228_despensa_secciones.sql. Los productos agotados (cantidad 0) quedan "sin medir",
-- porque la versión anterior no admite el cero; se pierden la sección y la comida de cada compra.
create or replace function public.agregar_despensa(p_items jsonb) returns void
language sql set search_path to '' as $$
  insert into public.despensa as d (nombre, cantidad, unidad, vence)
  select min(btrim(i.nombre)), case when count(distinct i.unidad) <= 1 and count(i.cantidad) = count(*) then sum(i.cantidad) end, coalesce(min(i.unidad), 'unidad'), min(i.vence)
    from jsonb_to_recordset(p_items) as i(nombre text, cantidad numeric, unidad text, vence date) group by public.clave_producto(i.nombre)
  on conflict (clave) do update set
    cantidad = case when d.unidad = excluded.unidad then d.cantidad + excluded.cantidad end,
    vence = least(d.vence, excluded.vence)
$$;

create or replace function public.agregar_mercado(p_items jsonb) returns void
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
create or replace function public.guardar_compras() returns integer
language plpgsql set search_path to '' as $$
declare v_items jsonb; n integer;
begin
  with b as (delete from public.mercado where comprado returning nombre, cantidad, unidad)
  select jsonb_agg(to_jsonb(b)), count(*) into v_items, n from b;
  if n > 0 then perform public.agregar_despensa(v_items); end if;
  return n;
end $$;

update public.despensa set cantidad = null where cantidad = 0;
alter table public.despensa drop column seccion, drop constraint despensa_cantidad_check, add constraint despensa_cantidad_check check (cantidad > 0);
alter table public.mercado drop column seccion, drop column para;
