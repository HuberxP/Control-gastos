-- Recetas favoritas y receta elegida (la que se está preparando). La app y Alexa leen y escriben los mismos datos.
-- Agrega dos columnas a recetas y una función; no toca otras tablas.
-- Reversible con 20261228_recetas_favoritas_revertir.sql.
alter table public.recetas
  add column favorita boolean not null default false,
  add column elegida boolean not null default false;
create unique index recetas_una_elegida on public.recetas (elegida) where elegida;

-- Deja elegida solo esa receta; con null, ninguna. Si la receta no existe, no cambia nada.
create function public.elegir_receta(p_id bigint) returns void
language plpgsql set search_path to '' as $$
begin
  update public.recetas set elegida = false where elegida and id is distinct from p_id;
  if p_id is null then return; end if;
  update public.recetas set elegida = true where id = p_id;
  if not found then raise exception 'La receta no existe'; end if;
end $$;
revoke all on function public.elegir_receta(bigint) from public, anon;
grant execute on function public.elegir_receta(bigint) to authenticated, service_role;

-- Lo que usa la función de Alexa, que entra con service_role.
grant select on public.despensa to service_role;
grant select, insert, update on public.mercado, public.recetas to service_role;
