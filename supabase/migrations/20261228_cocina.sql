-- Cocinar con la receta elegida: pasos hechos, charla con la IA e historial de lo preparado. Compartido con Alexa.
-- Agrega dos columnas a recetas, una tabla y una función, y actualiza elegir_receta(); no toca otras tablas.
-- Reversible con 20261228_cocina_revertir.sql (borra los pasos marcados, la charla y el historial).
alter table public.recetas
  add column hechos smallint[] not null default '{}', -- pasos terminados, desde 1
  add column chat jsonb not null default '[]' check (jsonb_typeof(chat) = 'array'); -- últimos mensajes: [{de: 'usuario' | 'ia', texto}]

-- Una fila por receta y día. Guarda el nombre para que el historial siga si la receta se elimina o se cambia.
create table public.recetas_preparadas (
  id bigint generated always as identity primary key,
  receta_id bigint references public.recetas (id) on delete set null,
  nombre text not null,
  fecha date not null default (now() at time zone 'America/Bogota')::date,
  unique (receta_id, fecha)
);
create index recetas_preparadas_fecha on public.recetas_preparadas (fecha desc);

-- Igual que antes, pero también olvida los pasos marcados y la charla de la receta anterior.
create or replace function public.elegir_receta(p_id bigint) returns void
language plpgsql set search_path to '' as $$
begin
  update public.recetas set elegida = false, paso = null, hechos = '{}', chat = '[]' where elegida and id is distinct from p_id;
  if p_id is null then return; end if;
  update public.recetas set elegida = true where id = p_id;
  if not found then raise exception 'La receta no existe'; end if;
end $$;

-- Anota que se preparó hoy (hora de Colombia) y termina la receta. Repetirla el mismo día no duplica.
create function public.marcar_preparada(p_id bigint) returns void
language plpgsql set search_path to '' as $$
begin
  insert into public.recetas_preparadas (receta_id, nombre) select id, nombre from public.recetas where id = p_id
    on conflict (receta_id, fecha) do update set nombre = excluded.nombre;
  if not found then raise exception 'La receta no existe'; end if;
  update public.recetas set elegida = false, paso = null, hechos = '{}', chat = '[]' where id = p_id;
end $$;

-- Seguridad: mismo esquema que el resto (RLS + es_propietario), sin acceso para anon.
alter table public.recetas_preparadas enable row level security;
create policy propietario_todo on public.recetas_preparadas for all to authenticated using ((select public.es_propietario())) with check ((select public.es_propietario()));
revoke all on public.recetas_preparadas from anon, public;
grant select, insert, update, delete on public.recetas_preparadas to authenticated;
grant select, insert, update on public.recetas_preparadas to service_role; -- la función de Alexa
revoke all on function public.marcar_preparada(bigint) from public, anon;
grant execute on function public.marcar_preparada(bigint) to authenticated, service_role;
