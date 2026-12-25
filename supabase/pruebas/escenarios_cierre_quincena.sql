-- Pruebas locales de 20261225_cierre_quincena.sql con datos simulados. NO se ejecuta en producción.
-- Uso: psql -f escenarios_cierre_quincena.sql (en una base vacía).
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role bypassrls; end if;
end $$;
\i esquema_local.sql
create or replace function public.hoy_co() returns date language sql stable as $$ select coalesce(nullif(current_setting('prueba.hoy', true), ''), '2027-02-10')::date $$;
create table public.ajustes (id integer primary key default 1, cuenta_ahorro_id bigint references cuentas(id));
insert into cuentas (nombre) values ('Banco'), ('Nu');
insert into ajustes values (1, 2);
insert into categorias (nombre, tipo) values ('Comidas', 'egreso'), ('Transporte', 'egreso'), ('Nómina', 'ingreso'), ('Ropa', 'egreso');
insert into terceros (nombre) values ('Persona A');
insert into deudas (tercero_id, direccion, monto_base) values (1, 'debo', 500000), (1, 'me_deben', 0);
\i ../migrations/20261225_cierre_quincena.sql

create temp table r (n text, ok boolean, dato text);
create function pg_temp.c(hoy text, atras int default null) returns json language plpgsql as $$ begin perform set_config('prueba.hoy', hoy, false); return public.cierre_quincena(atras); end $$;
create function pg_temp.prueba(n text, ok boolean, j json) returns void language sql as $$ insert into r values (n, coalesce(ok, false), j::text) $$;

select pg_temp.prueba('C1 sin movimientos no falla', (j->>'atras')::int = 0 and (j->>'anterior') is null and (j#>>'{actual,ganado}')::numeric = 0 and not (j->>'hay_mas')::boolean and json_array_length(j->'categorias') = 0, j) from pg_temp.c('2027-02-10') j;

insert into movimientos (fecha, tipo, monto, cuenta_id, cuenta_destino_id, categoria_id, deuda_id, deuda_rol) values
  -- Quincena del 31 dic al 14 ene
  ('2026-12-31', 'ingreso', 1000000, 1, null, 3, null, null), ('2027-01-02', 'egreso', 200000, 1, null, 1, null, null),
  ('2027-01-14', 'egreso', 100000, 1, null, 4, null, null), ('2027-01-05', 'transferencia', 150000, 1, 2, null, null, null),
  -- Quincena del 15 al 28 ene (la nómina siguiente llega el 29, antes del 31)
  ('2027-01-15', 'ingreso', 1200000, 1, null, 3, null, null), ('2027-01-16', 'egreso', 250000, 1, null, 1, null, null),
  ('2027-01-28', 'egreso', 50000, 1, null, 2, null, null), ('2027-01-20', 'transferencia', 300000, 1, 2, null, null, null),
  ('2027-01-21', 'transferencia', 100000, 2, 1, null, null, null), ('2027-01-22', 'egreso', 80000, 1, null, null, 1, 'abono'),
  ('2027-01-23', 'egreso', 60000, 1, null, null, 2, 'origen'), ('2027-01-24', 'ingreso', 20000, 1, null, null, 2, 'abono'),
  -- Quincena del 29 ene al 14 feb
  ('2027-01-29', 'ingreso', 900000, 1, null, 3, null, null), ('2027-01-30', 'egreso', 70000, 1, null, 1, null, null);

select pg_temp.prueba('C2 por defecto, la última cerrada; la nómina anticipada la cierra el 28', (j->>'atras')::int = 1 and not (j->>'en_curso')::boolean and (j->>'inicio') = '2027-01-15' and (j->>'fin') = '2027-01-28' and (j->>'hasta') = '2027-01-28', j) from pg_temp.c('2027-02-10') j;
select pg_temp.prueba('C3 ganado y gastado sin deudas; ahorro neto de retiros', (j#>>'{actual,ganado}')::numeric = 1200000 and (j#>>'{actual,gastado}')::numeric = 300000 and (j#>>'{actual,ahorrado}')::numeric = 200000, j) from pg_temp.c('2027-02-10') j;
select pg_temp.prueba('C4 deudas aparte y balance que cuadra', (a->>'deudas_pagadas')::numeric = 80000 and (a->>'prestado')::numeric = 60000 and (a->>'cobrado')::numeric = 20000 and (a->>'recibido_prestado')::numeric = 0
  and (a->>'balance')::numeric = 1200000 - 300000 - 80000 - 60000 + 20000, a) from (select pg_temp.c('2027-02-10')->'actual' a) x;
select pg_temp.prueba('C5 compara con la anterior completa', (j#>>'{anterior,inicio}') = '2026-12-31' and (j#>>'{anterior,hasta}') = '2027-01-14' and (j#>>'{anterior,ganado}')::numeric = 1000000 and (j#>>'{anterior,gastado}')::numeric = 300000 and (j#>>'{anterior,ahorrado}')::numeric = 150000 and not (j->>'anterior_parcial')::boolean, j) from pg_temp.c('2027-02-10') j;
select pg_temp.prueba('C6 categorías de ambas quincenas', json_array_length(k) = 3 and (k#>>'{0,categoria}') = 'Comidas' and (k#>>'{0,actual}')::numeric = 250000 and (k#>>'{0,anterior}')::numeric = 200000 and (k#>>'{2,categoria}') = 'Ropa' and (k#>>'{2,actual}')::numeric = 0
  and (select sum((x->>'actual')::numeric) = 300000 and sum((x->>'anterior')::numeric) = 300000 from json_array_elements(k) x), k) from (select pg_temp.c('2027-02-10')->'categorias' k) y;
select pg_temp.prueba('C7 en curso: solo los mismos días de la anterior', (j->>'inicio') = '2027-01-29' and (j->>'fin') = '2027-02-14' and (j->>'hasta') = '2027-01-30' and (j->>'en_curso')::boolean and (j#>>'{anterior,hasta}') = '2027-01-16' and (j#>>'{anterior,gastado}')::numeric = 250000, j) from pg_temp.c('2027-01-30', 0) j;
select pg_temp.prueba('C8 las quincenas no se cruzan ni dejan huecos', (select bool_and(s = f + 1) from (select (pg_temp.c('2027-02-10', n)->>'inicio')::date s, (pg_temp.c('2027-02-10', n + 1)->>'fin')::date f from generate_series(0, 30) n) x), null);
select pg_temp.prueba('C9 primera quincena: sin anterior ni más historial', (j->>'inicio') = '2026-12-31' and (j->>'anterior') is null and not (j->>'hay_mas')::boolean and (j#>>'{categorias,0,anterior}') is null, j) from pg_temp.c('2027-02-10', 2) j;
select pg_temp.prueba('C10 el día de pago ya cierra la quincena', (j->>'inicio') = '2027-01-29' and (j->>'fin') = '2027-02-14' and (j->>'atras')::int = 1, j) from pg_temp.c('2027-02-15') j;
select pg_temp.prueba('C11 febrero: la quincena del 15 termina el 27', (j->>'inicio') = '2027-02-15' and (j->>'fin') = '2027-02-27', j) from pg_temp.c('2027-02-20', 0) j;
delete from movimientos where fecha < '2027-01-20';
select pg_temp.prueba('C12 empezó a registrar a mitad de la anterior: comparación parcial', (j->>'anterior_parcial')::boolean and (j->>'primer_registro') = '2027-01-20', j) from pg_temp.c('2027-02-15') j;
select pg_temp.prueba('C13 en curso y aún sin registros en esos mismos días', (j->>'anterior') is null, j) from pg_temp.c('2027-01-30', 0) j;
select pg_temp.prueba('C14 sin cerrada con movimientos, muestra la que está en curso', (j->>'atras')::int = 0, j) from pg_temp.c('2027-01-22') j;
select pg_temp.prueba('C15 un valor fuera de rango no falla', (j->>'atras')::int = 0, j) from pg_temp.c('2027-02-10', -3) j;
update ajustes set cuenta_ahorro_id = null;
select pg_temp.prueba('C16 sin cuenta de ahorro: null, no cero', (j->>'cuenta_ahorro') is null and (j#>>'{actual,ahorrado}') is null, j) from pg_temp.c('2027-02-10') j;
delete from ajustes;
select pg_temp.prueba('C17 sin fila de ajustes no falla', (j#>>'{actual,ganado}') is not null, j) from pg_temp.c('2027-02-10') j;
select pg_temp.prueba('C18 permisos: anon no, app y Alexa sí', not has_function_privilege('anon', 'public.cierre_quincena(int)', 'execute') and not has_function_privilege('anon', 'public.inicio_quincena(date)', 'execute') and has_function_privilege('authenticated', 'public.cierre_quincena(int)', 'execute') and has_function_privilege('service_role', 'public.cierre_quincena(int)', 'execute'), null);
\i ../migrations/20261225_cierre_quincena_revertir.sql
select pg_temp.prueba('C19 revertir', to_regprocedure('public.cierre_quincena(int)') is null and to_regprocedure('public.inicio_quincena(date)') is null, null);
select case when ok then 'OK' else 'FALLA' end, n, case when not ok then dato end from r;
