-- Pruebas locales de 20261231_nomina.sql con datos simulados. NO se ejecuta en producción.
-- Uso, en una base vacía y desde esta carpeta: psql -f escenarios_nomina.sql
do $$ declare r text; begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if not exists (select 1 from pg_roles where rolname = r) then execute 'create role ' || r; end if;
  end loop;
end $$;
create or replace function public.es_propietario() returns boolean language sql stable as $$ select coalesce(current_setting('prueba.propietario', true), 'no') = 'si' $$;
grant usage on schema public to anon, authenticated, service_role;
\i ../migrations/20261223_jornada_laboral.sql
\i ../migrations/20261223_reglas_pago.sql
\i ../migrations/20261223_desfase_pago.sql
insert into jornada_config (salario_base) values (2100000);
insert into marcaciones (entrada, salida, nota) values ('2026-12-01 05:55-05', '2026-12-01 14:10-05', 'uno'), ('2026-12-06 05:55-05', '2026-12-06 14:10-05', null);
create table antes as select id, entrada, salida, origen, nota, creado from marcaciones;
\i ../migrations/20261231_nomina.sql

create temp table r (n text, ok boolean);
grant all on r to public;
create or replace function pg_temp.falla(sql text) returns boolean language plpgsql as $$ begin execute sql; return false; exception when others then return true; end $$;

insert into r select 'N1 las marcaciones quedan iguales', not exists ((table antes) except (select id, entrada, salida, origen, nota, creado from marcaciones)) and (select count(*) from marcaciones) = 2;
insert into r select 'N2 el salario sale de la configuración anterior', valor = 2100000 from nomina_parametros where clave = 'salario_mensual';
insert into r select 'N3 cinco conceptos iniciales sin valor', count(*) = 5 and bool_and(valor is null) from nomina_concepto_versiones;
insert into r select 'N4 turno inválido rechazado', pg_temp.falla($q$update marcaciones set turno = '6-14'$q$);
insert into r select 'N5 quincena inválida rechazada', pg_temp.falla($q$insert into nomina_ajustes values (1, '2026-13-1', 1)$q$);
insert into r select 'N6 valor negativo rechazado', pg_temp.falla($q$insert into nomina_ajustes values (1, '2026-12-1', -1)$q$);

set role anon;
insert into r select 'N7 anon no lee', pg_temp.falla('select * from nomina_conceptos');
insert into r select 'N8 anon no guarda conceptos', pg_temp.falla($q$select guardar_concepto(null, 'X', 'ingreso', '{}')$q$);
set role service_role;
insert into r select 'N9 Alexa lee y no escribe', (select has_table_privilege('service_role', 'nomina_parametros', 'select')) and pg_temp.falla('delete from nomina_parametros');
set role authenticated;
insert into r select 'N10 otra cuenta no ve nada', (select count(*) from nomina_parametros) = 0;
insert into r select 'N11 otra cuenta no guarda', pg_temp.falla($q$select guardar_concepto(null, 'X', 'ingreso', '{"desde":"2026-12-1","valor":1,"suma_base":false,"aplica":"cada"}')$q$);
set prueba.propietario = 'si';
select guardar_concepto(1, 'Descuento casino', 'descuento', '{"desde":"2026-12-1","valor":60000,"suma_base":false,"aplica":"cada"}');
select guardar_concepto(3, 'Prima legal', 'ingreso', '{"desde":"2026-12-1","valor":50000,"suma_base":false,"aplica":"elegidas","quincenas":["2026-12-1"]}');
select guardar_concepto(null, ' Bono ', 'ingreso', '{"desde":"2026-12-2","valor":1000,"suma_base":true,"aplica":"q2","activo":false}');
insert into r select 'N12 guarda versiones sin borrar la anterior', (select count(*) from nomina_concepto_versiones where concepto_id = 1) = 2;
insert into r select 'N13 guarda las quincenas elegidas', exists (select 1 from nomina_concepto_versiones where concepto_id = 3 and quincenas = '{2026-12-1}');
insert into r select 'N14 concepto nuevo, desactivado', exists (select 1 from nomina_conceptos c join nomina_concepto_versiones v on v.concepto_id = c.id where nombre = 'Bono' and not activo and suma_base);
insert into r select 'N15 nombre repetido rechazado', pg_temp.falla($q$select guardar_concepto(null, 'bono', 'ingreso', '{"desde":"2026-12-2"}')$q$);
insert into r select 'N16 versión con valor exige cuándo aplica', pg_temp.falla($q$select guardar_concepto(null, 'Otro', 'ingreso', '{"desde":"2026-12-2","valor":5}')$q$) and not exists (select 1 from nomina_conceptos where nombre = 'Otro');
insert into r select 'N17 el historial no se borra', pg_temp.falla('delete from nomina_concepto_versiones') and pg_temp.falla('update nomina_concepto_versiones set valor = 0');
update marcaciones set turno = '06:00-14:00', compensatorio = true where nota is null;
insert into r select 'N18 corrige turno y compensatorio', count(*) = 1 from marcaciones where turno = '06:00-14:00' and compensatorio;
reset role;
\i ../migrations/20261231_nomina_revertir.sql
insert into r select 'N19 revertir conserva las marcaciones', not exists ((table antes) except (table marcaciones)) and to_regclass('nomina_conceptos') is null;
select n, case when ok then 'OK' else 'FALLA' end from r;
select count(*) filter (where ok) || '/' || count(*) as resultado from r;
