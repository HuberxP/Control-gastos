-- Pruebas locales de 20261225_pin_alexa.sql con datos simulados. NO se ejecuta en producción.
-- Uso: psql -f escenarios_pin_alexa.sql (en una base vacía).
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
create schema if not exists extensions;
create extension if not exists pgcrypto schema extensions;
create or replace function public.es_propietario() returns boolean language sql stable as $$ select coalesce(current_setting('prueba.propietario', true), 'no') = 'si' $$;
create temp table r (n text, ok boolean);
grant all on r to anon, authenticated, service_role;
create or replace function public.espera_error(sql text) returns boolean language plpgsql as $$
begin execute sql; return false; exception when others then return true; end $$;
\i ../migrations/20261225_pin_alexa.sql

set role service_role;
insert into r select 'P01 sin PIN', public.estado_pin_alexa() = 'sin_pin';
insert into r select 'P02 sin PIN nada verifica', public.verificar_pin_alexa('1234') = 'mal';
set role authenticated;
insert into r select 'P03 otro usuario no guarda ni consulta', espera_error($q$select public.guardar_pin_alexa('1234')$q$) and espera_error('select public.tiene_pin_alexa()');
set prueba.propietario = 'si';
insert into r select 'P04 PIN inválido', bool_and(espera_error(format('select public.guardar_pin_alexa(%L)', x))) from unnest(array['', '123', '12345', 'abcd', E'1234\n']) x;
select public.guardar_pin_alexa('0412');
insert into r select 'P05 el propietario guarda', public.tiene_pin_alexa();
insert into r select 'P06 la app no lee el hash ni verifica', espera_error('select * from public.alexa_pin') and espera_error($q$select public.verificar_pin_alexa('0412')$q$);
set role anon;
insert into r select 'P07 anónimo no puede nada', bool_and(espera_error(x)) from unnest(array['select * from public.alexa_pin', 'select public.estado_pin_alexa()', 'select public.tiene_pin_alexa()', $q$select public.guardar_pin_alexa('1111')$q$, $q$select public.verificar_pin_alexa('0412')$q$]) x;
reset role;
insert into r select 'P08 se guarda cifrado', hash not like '%0412%' and hash like '$2a$%' from alexa_pin;
set role service_role;
insert into r select 'P09 correcto', public.verificar_pin_alexa('0412') = 'ok' and public.estado_pin_alexa() = 'activo';
insert into r select 'P10 primer error', public.verificar_pin_alexa('0000') = 'mal';
insert into r select 'P11 segundo error', public.verificar_pin_alexa(null) = 'mal';
insert into r select 'P12 acertar reinicia la cuenta', public.verificar_pin_alexa('0412') = 'ok';
select public.verificar_pin_alexa('1'); select public.verificar_pin_alexa('1');
insert into r select 'P13 tercer error bloquea', public.verificar_pin_alexa('1') = 'bloqueado';
insert into r select 'P14 bloqueado aunque acierte', public.verificar_pin_alexa('0412') = 'bloqueado' and public.estado_pin_alexa() = 'bloqueado';
reset role;
update alexa_pin set bloqueado_hasta = now() - interval '1 second';
insert into r select 'P15 pasado el tiempo vuelve a servir', public.verificar_pin_alexa('0412') = 'ok';
set role authenticated;
select public.guardar_pin_alexa(null);
insert into r select 'P16 quitar el PIN', not public.tiene_pin_alexa();
reset role;
\i ../migrations/20261225_pin_alexa_revertir.sql
insert into r select 'P17 revertir', to_regclass('public.alexa_pin') is null and not exists (select 1 from pg_proc where proname like '%pin_alexa');
select case when ok then 'OK' else 'FALLA' end, n from r order by n;
