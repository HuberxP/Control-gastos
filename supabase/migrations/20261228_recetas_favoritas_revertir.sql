-- Revierte 20261228_recetas_favoritas.sql. Las recetas se conservan; se pierde cuáles eran favoritas y la elegida.
-- No quita los permisos de service_role, que Supabase ya da por defecto.
drop function public.elegir_receta(bigint);
drop index public.recetas_una_elegida;
alter table public.recetas drop column favorita, drop column elegida, drop column paso;
