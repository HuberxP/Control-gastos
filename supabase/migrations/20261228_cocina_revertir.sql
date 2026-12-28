-- Revierte 20261228_cocina.sql. Se pierden los pasos marcados, la charla y el historial; las recetas quedan.
drop function public.marcar_preparada(bigint);
drop table public.recetas_preparadas;
create or replace function public.elegir_receta(p_id bigint) returns void
language plpgsql set search_path to '' as $$
begin
  update public.recetas set elegida = false, paso = null where elegida and id is distinct from p_id;
  if p_id is null then return; end if;
  update public.recetas set elegida = true where id = p_id;
  if not found then raise exception 'La receta no existe'; end if;
end $$;
alter table public.recetas drop column hechos, drop column chat;
