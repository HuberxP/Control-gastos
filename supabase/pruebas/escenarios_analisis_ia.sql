-- Pruebas locales de 20261223_analisis_ia.sql y 20261225_guardar_analisis_web.sql con datos simulados. NO se ejecuta en producción.
-- Uso: psql -f escenarios_analisis_ia.sql (en una base vacía).
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role bypassrls; end if;
end $$;
create or replace function public.es_propietario() returns boolean language sql stable as $$ select coalesce(current_setting('prueba.propietario', true), 'no') = 'si' $$;
grant usage on schema public to anon, authenticated, service_role;
\i ../migrations/20261223_analisis_ia.sql

create temp table r (n text, ok boolean);
grant all on r to public;
create or replace function pg_temp.espera_error(sql text) returns boolean language plpgsql as $$
begin execute sql; return false; exception when others then return true; end $$;

set role service_role;
insert into analisis_ia (datos_enviados) values ('{"saldo_total": 1000}');
update analisis_ia set estado = 'listo', resumen = 'Prueba';
insert into r select 'A1 la función crea y completa', count(*)=1 from analisis_ia where estado='listo';
insert into r select 'A2 listo sin resumen rechazado', pg_temp.espera_error($q$insert into analisis_ia (datos_enviados, estado) values ('{}', 'listo')$q$);
insert into r select 'A3 estado inválido rechazado', pg_temp.espera_error($q$insert into analisis_ia (datos_enviados, estado) values ('{}', 'x')$q$);
reset role;
set role anon;
insert into r select 'A4 anon no puede leer', pg_temp.espera_error('select * from analisis_ia');
reset role;
set role authenticated;
insert into r select 'A5 no propietario ve 0', (select count(*) from analisis_ia)=0;
delete from analisis_ia;
set prueba.propietario = 'si';
insert into r select 'A6 no propietario no borró; propietario lee', (select count(*) from analisis_ia)=1;
insert into r select 'A7 propietario no puede insertar', pg_temp.espera_error($q$insert into analisis_ia (datos_enviados) values ('{}')$q$);
delete from analisis_ia;
insert into r select 'A8 propietario puede borrar', (select count(*) from analisis_ia)=0;
reset role;
\i ../migrations/20261225_guardar_analisis_web.sql
set role anon;
insert into r select 'B1 anon no puede guardar', pg_temp.espera_error($q$select guardar_analisis_web('{}', 'x')$q$);
reset role;
set role authenticated;
set prueba.propietario = 'no';
insert into r select 'B2 no propietario no puede guardar', pg_temp.espera_error($q$select guardar_analisis_web('{}', 'x')$q$);
set prueba.propietario = 'si';
select guardar_analisis_web('{"saldo_total": 1}', 'Texto', 'm');
insert into r select 'B3 propietario guarda como web y listo', count(*)=1 from analisis_ia where origen='web' and estado='listo' and resumen='Texto' and modelo='m';
insert into r select 'B4 vacío rechazado', pg_temp.espera_error($q$select guardar_analisis_web('{}', '  ')$q$);
insert into r select 'B5 demasiado grande rechazado', pg_temp.espera_error($q$select guardar_analisis_web('{}', repeat('x', 20001))$q$);
insert into r select 'B6 insertar directo sigue bloqueado', pg_temp.espera_error($q$insert into analisis_ia (datos_enviados) values ('{}')$q$);
reset role;
\i ../migrations/20261225_guardar_analisis_web_revertir.sql
insert into r select 'B7 reversión quita la función y conserva los análisis', to_regprocedure('public.guardar_analisis_web(jsonb,text,text)') is null and (select count(*) from analisis_ia)=1;
\i ../migrations/20261223_analisis_ia_revertir.sql
insert into r select 'A9 reversión completa', to_regclass('public.analisis_ia') is null;
select n, case when ok then 'OK' else 'FALLA' end from r;
select count(*) filter (where ok) || '/' || count(*) as resultado from r;
