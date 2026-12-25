-- Pruebas locales de 20261224_horario.sql con datos simulados. NO se ejecuta en producción.
-- Uso: psql -f escenarios_horario.sql (en una base vacía).
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role bypassrls; end if;
end $$;
create or replace function public.es_propietario() returns boolean language sql stable as $$ select coalesce(current_setting('prueba.propietario', true), 'no') = 'si' $$;
grant usage on schema public to anon, authenticated, service_role;
\i ../migrations/20261224_horario.sql
create temp table r (n text, ok boolean);
grant all on r to public;
create or replace function pg_temp.espera_error(sql text) returns boolean language plpgsql as $$
begin execute sql; return false; exception when others then return true; end $$;

insert into horario values ('2026-12-28', false, '06:00', '14:00'), ('2026-12-29', false, '22:00', '06:00'), ('2026-12-30', true, null, null);
insert into r select 'H1 turno, nocturno y descanso', count(*) = 3 from horario;
insert into r select 'H2 trabajo sin salida rechazado', pg_temp.espera_error($q$insert into horario values ('2026-12-31', false, '06:00', null)$q$);
insert into r select 'H3 descanso con horas rechazado', pg_temp.espera_error($q$insert into horario values ('2026-12-31', true, '06:00', '14:00')$q$);
insert into r select 'H4 misma hora rechazada', pg_temp.espera_error($q$insert into horario values ('2026-12-31', false, '06:00', '06:00')$q$);
insert into r select 'H5 un solo registro por día', pg_temp.espera_error($q$insert into horario values ('2026-12-28', true, null, null)$q$);
set role anon;
insert into r select 'H6 anon no puede leer', pg_temp.espera_error('select * from horario');
reset role;
set role authenticated;
insert into r select 'H7 no propietario ve 0', (select count(*) from horario) = 0;
insert into r select 'H8 no propietario no escribe', pg_temp.espera_error($q$insert into horario values ('2027-01-01', true, null, null)$q$);
set prueba.propietario = 'si';
insert into horario values ('2026-12-28', true, null, null) on conflict (fecha) do update set libre = excluded.libre, entrada = excluded.entrada, salida = excluded.salida;
insert into r select 'H9 propietario ve y reemplaza', count(*) = 3 and bool_or(libre and fecha = '2026-12-28') from horario;
reset role;
set role service_role;
insert into r select 'H10 Alexa lee', count(*) = 3 from horario;
reset role;
\i ../migrations/20261224_horario_revertir.sql
insert into r select 'H11 revertir', to_regclass('public.horario') is null;
select case when ok then 'OK' else 'FALLA' end, n from r;
