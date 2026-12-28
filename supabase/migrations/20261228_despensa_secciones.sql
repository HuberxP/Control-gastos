-- Despensa por secciones (nevera, alacena, otros), productos en cero y para qué comida es cada compra.
-- Agrega columnas a despensa y mercado y actualiza sus tres funciones; no toca otras tablas ni permisos.
-- cantidad 0 = "agotado": el producto se conserva para volver a pedirlo. cantidad null = "hay, sin medir".
-- Reversible con 20261228_despensa_secciones_revertir.sql.
alter table public.despensa
  add column seccion text not null default 'otros' check (seccion in ('nevera', 'alacena', 'otros')),
  drop constraint despensa_cantidad_check,
  add constraint despensa_cantidad_check check (cantidad >= 0);
alter table public.mercado
  add column seccion text check (seccion in ('nevera', 'alacena', 'otros')),
  add column para text check (length(para) <= 300);

-- Suma cantidades solo si están en la misma unidad y ambas se conocen; si no, queda "sin medir".
-- Lo agotado empieza de nuevo, y agregar con cantidad 0 lo deja agotado. Sin sección, conserva la que tenía.
create or replace function public.agregar_despensa(p_items jsonb) returns void
language sql set search_path to '' as $$
  insert into public.despensa as d (nombre, cantidad, unidad, vence, seccion)
  select min(btrim(i.nombre)), case when count(distinct i.unidad) <= 1 and count(i.cantidad) = count(*) then sum(i.cantidad) end, coalesce(min(i.unidad), 'unidad'), min(i.vence),
      coalesce(min(i.seccion), (select x.seccion from public.despensa x where x.clave = public.clave_producto(min(i.nombre))), 'otros')
    from jsonb_to_recordset(p_items) as i(nombre text, cantidad numeric, unidad text, vence date, seccion text) group by public.clave_producto(i.nombre)
  on conflict (clave) do update set
    cantidad = case when d.cantidad = 0 or excluded.cantidad = 0 then excluded.cantidad when d.unidad = excluded.unidad then d.cantidad + excluded.cantidad end,
    unidad = case when d.cantidad = 0 then excluded.unidad else d.unidad end,
    vence = case when d.cantidad = 0 then excluded.vence else least(d.vence, excluded.vence) end,
    seccion = excluded.seccion
$$;

create or replace function public.agregar_mercado(p_items jsonb) returns void
language sql set search_path to '' as $$
  insert into public.mercado as m (nombre, cantidad, unidad, seccion, para)
  select min(btrim(i.nombre)), case when count(distinct i.unidad) <= 1 and count(i.cantidad) = count(*) then sum(i.cantidad) end, coalesce(min(i.unidad), 'unidad'),
      min(i.seccion), left(nullif(btrim(min(i.para)), ''), 300)
    from jsonb_to_recordset(p_items) as i(nombre text, cantidad numeric, unidad text, seccion text, para text) group by public.clave_producto(i.nombre)
  on conflict (clave) do update set
    cantidad = case when m.comprado then excluded.cantidad when m.unidad = excluded.unidad then m.cantidad + excluded.cantidad end,
    unidad = case when m.comprado then excluded.unidad else m.unidad end,
    seccion = coalesce(excluded.seccion, m.seccion),
    para = case when m.comprado then excluded.para when strpos(m.para, excluded.para) > 0 then m.para
      else left(nullif(concat_ws(', ', m.para, excluded.para), ''), 300) end,
    comprado = false
$$;

create or replace function public.guardar_compras() returns integer
language plpgsql set search_path to '' as $$
declare v_items jsonb; n integer;
begin
  with b as (delete from public.mercado where comprado returning nombre, cantidad, unidad, seccion)
  select jsonb_agg(to_jsonb(b)), count(*) into v_items, n from b;
  if n > 0 then perform public.agregar_despensa(v_items); end if;
  return n;
end $$;
