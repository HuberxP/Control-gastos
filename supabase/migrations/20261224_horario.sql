-- Horario planeado (ESX): un registro por día. Solo crea una tabla nueva; no toca las marcaciones.
-- Reversible con 20261224_horario_revertir.sql.
create table public.horario (
  fecha    date primary key,
  libre    boolean not null default false,
  entrada  time,
  salida   time, -- si es más temprano que la entrada, el turno termina al día siguiente
  constraint horario_completo check (
    (libre and entrada is null and salida is null)
    or (not libre and entrada is not null and salida is not null and entrada <> salida))
);

-- Seguridad: mismo esquema que el resto (RLS + es_propietario), sin acceso para anon.
alter table public.horario enable row level security;
create policy propietario_todo on public.horario for all to authenticated
  using ((select public.es_propietario())) with check ((select public.es_propietario()));
revoke all on public.horario from anon, public;
grant select, insert, update, delete on public.horario to authenticated;
grant select on public.horario to service_role; -- la función de Alexa solo lo lee
