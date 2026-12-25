-- Pruebas locales de 20261225_plan_dinero.sql con datos simulados. NO se ejecuta en producción.
-- Uso: psql -f escenarios_plan_dinero.sql (en una base vacía).
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role bypassrls; end if;
end $$;
\i esquema_local.sql
-- Fecha controlada por la prueba.
create or replace function public.hoy_co() returns date language sql stable as $$ select coalesce(nullif(current_setting('prueba.hoy', true), ''), '2026-12-20')::date $$;
create table public.recurrentes (id bigint generated always as identity primary key, nombre text not null, tipo text default 'egreso' not null, monto numeric not null, cuenta_id bigint, categoria_id bigint, lugar text, dia_mes integer not null, modo text default 'auto' not null, activo boolean default true not null, ultimo_mes date, creado timestamptz default now() not null);
create table public.ajustes (id integer primary key default 1);
insert into ajustes default values;
-- Copias de las definiciones de producción que usa plan_dinero().
create view public.v_cuentas as select id, nombre, tipo, color, activa, orden, saldo_inicial,
  saldo_inicial + coalesce((select sum(case when m.tipo = 'ingreso' then m.monto else -m.monto end) from movimientos m where m.cuenta_id = c.id), 0)
  + coalesce((select sum(m.monto) from movimientos m where m.cuenta_destino_id = c.id), 0) as saldo, banco from cuentas c;
create function public.recurrentes_pendientes() returns table(id bigint, nombre text, tipo text, monto numeric, cuenta_id bigint, categoria_id bigint, lugar text, modo text, fecha_programada date, dias_faltan integer) language sql stable set search_path to '' as $$
  with base as (select r.*, date_trunc('month', public.hoy_co())::date as ini, (date_trunc('month', public.hoy_co()) + interval '1 month - 1 day')::date as fin
    from public.recurrentes r where r.activo and (r.ultimo_mes is null or r.ultimo_mes < date_trunc('month', public.hoy_co())::date))
  select b.id, b.nombre, b.tipo, b.monto, b.cuenta_id, b.categoria_id, b.lugar, b.modo, least(b.ini + (b.dia_mes - 1), b.fin), least(b.ini + (b.dia_mes - 1), b.fin) - public.hoy_co() from base b order by 9 $$;
create function public.gastos_categoria(p_desde date, p_hasta date) returns table(categoria_id bigint, categoria text, tope_mensual numeric, total numeric) language sql stable set search_path to '' as $$
  select cat.id, coalesce(cat.nombre, 'Sin categoría'), cat.tope_mensual, sum(m.monto) from public.movimientos m left join public.categorias cat on cat.id = m.categoria_id
  where m.tipo = 'egreso' and m.deuda_id is null and m.fecha between p_desde and p_hasta group by cat.id, cat.nombre, cat.tope_mensual order by 4 desc $$;

insert into cuentas (nombre, tipo, banco, saldo_inicial) values ('Efectivo', 'efectivo', null, 50000), ('Billetera', 'billetera', 'nequi', 300000), ('Banco', 'banco', 'bancolombia', 1000000), ('Nu', 'banco', 'nu', 500000);
insert into categorias (nombre, tipo, tope_mensual) values ('Comidas', 'egreso', 310000), ('Internet', 'egreso', 80000), ('Ropa', 'egreso', null), ('Nómina', 'ingreso', null);
insert into terceros (nombre) values ('Persona A');
insert into movimientos (fecha, tipo, monto, cuenta_id, categoria_id) values ('2026-12-18', 'egreso', 100000, 3, 1);
insert into recurrentes (nombre, monto, categoria_id, dia_mes) values ('Internet', 80000, 2, 28), ('Arriendo', 400000, null, 5);
update recurrentes set ultimo_mes = '2026-12-01' where nombre = 'Arriendo';
insert into deudas (tercero_id, direccion, monto_base, fecha_limite, estado) values (1, 'debo', 60000, '2026-12-30', 'activa'), (1, 'debo', 90000, null, 'activa'), (1, 'debo', 70000, '2026-12-22', 'pausada'), (1, 'me_deben', 40000, '2026-12-22', 'activa');
\i ../migrations/20261225_plan_dinero.sql

create temp table r (n text, ok boolean, dato text);
grant all on r to public;
create function pg_temp.p(hoy text) returns json language plpgsql as $$ begin perform set_config('prueba.hoy', hoy, false); return public.plan_dinero(); end $$;
create function pg_temp.prueba(n text, ok boolean, j json) returns void language sql as $$ insert into r values (n, coalesce(ok, false), j::text) $$;

select pg_temp.prueba('P1 valores iniciales: Nu y Comidas', (select cuenta_ahorro_id = 4 and categoria_comida_id = 1 and ahorro_pct = 50 and colchon = 0 from ajustes), null);
-- 20 dic: disponible 1.250.000 (sin Nu) − internet 80.000 − deuda 60.000 − comidas 210.000 = 900.000
select pg_temp.prueba('P2 plan hasta fin de mes', (j->>'proximo_pago') = '2026-12-31' and (j->>'dias')::int = 12 and (j->>'disponible')::numeric = 1250000 and (j->>'fijos')::numeric = 80000
  and (j->>'deudas')::numeric = 60000 and (j->>'deudas_otras')::numeric = 90000 and (j#>>'{comida,para_gastar}')::numeric = 210000 and (j#>>'{comida,por_dia}')::numeric = 17500
  and (j->>'reserva_otros')::numeric = 0 and (j->>'ahorro')::numeric = 450000 and (j->>'libre')::numeric = 450000 and (j#>>'{cuenta_ahorro,saldo}')::numeric = 500000, j) from pg_temp.p('2026-12-20') j;
select pg_temp.prueba('P3 el dinero cuadra', (j->>'disponible')::numeric = (j->>'fijos')::numeric + (j->>'deudas')::numeric + (j->>'reserva_comida')::numeric + (j->>'reserva_otros')::numeric + (j->>'colchon')::numeric + (j->>'ahorro')::numeric + (j->>'libre')::numeric, j) from pg_temp.p('2026-12-20') j;
-- 31 dic (día de pago): cubre hasta el 15 de enero, con arriendo del 5 y la mitad proporcional de los topes de enero.
select pg_temp.prueba('P4 el día de pago planea la quincena siguiente', (j->>'proximo_pago') = '2027-01-15' and (j->>'fijos')::numeric = 480000 and (j->>'reserva_comida')::numeric = 210000 + 150000, j) from pg_temp.p('2026-12-31') j;
select pg_temp.prueba('P5 antes del 15 solo aparta la parte proporcional', (j->>'proximo_pago') = '2027-01-15' and (j->>'reserva_comida')::numeric = round(310000 * 6 / 22.0), j) from pg_temp.p('2027-01-10') j;
insert into movimientos (fecha, tipo, monto, cuenta_id, categoria_id) values ('2026-12-30', 'ingreso', 1000000, 3, 4);
select pg_temp.prueba('P6 nómina anticipada pasa al pago siguiente', (j->>'proximo_pago') = '2027-01-15' and (j->>'disponible')::numeric = 2250000, j) from pg_temp.p('2026-12-30') j;
select pg_temp.prueba('P7 la nómina de fin de mes no afecta el pago del 15', (j->>'proximo_pago') = '2027-01-15', j) from pg_temp.p('2027-01-02') j;
delete from movimientos where tipo = 'ingreso';
-- Después de transferir lo sugerido no se pide otra vez; retirar del ahorro sí lo reabre.
insert into movimientos (fecha, tipo, monto, cuenta_id, cuenta_destino_id) values ('2026-12-20', 'transferencia', 450000, 3, 4);
select pg_temp.prueba('P6b transferir lo sugerido cumple el plan', (j->>'ya_ahorrado')::numeric = 450000 and (j->>'ahorro')::numeric = 0 and (j->>'libre')::numeric = 450000, j) from pg_temp.p('2026-12-20') j;
select pg_temp.prueba('P6c en la quincena siguiente empieza de cero', (j->>'ya_ahorrado')::numeric = 0, j) from pg_temp.p('2026-12-31') j;
insert into movimientos (fecha, tipo, monto, cuenta_id, cuenta_destino_id) values ('2026-12-20', 'transferencia', 100000, 4, 3);
select pg_temp.prueba('P6d un retiro del ahorro se descuenta', (j->>'ya_ahorrado')::numeric = 350000 and (j->>'ahorro')::numeric = 100000 and (j->>'libre')::numeric = 450000, j) from pg_temp.p('2026-12-20') j;
delete from movimientos where tipo = 'transferencia';
insert into movimientos (fecha, tipo, monto, cuenta_id, categoria_id) values ('2026-12-30', 'ingreso', 1000000, 3, 4);
insert into movimientos (fecha, tipo, monto, cuenta_id, cuenta_destino_id) values ('2026-12-30', 'transferencia', 200000, 3, 4);
select pg_temp.prueba('P6e con nómina anticipada, la transferencia cuenta al día siguiente', (j->>'ya_ahorrado')::numeric = 200000, j) from pg_temp.p('2026-12-31') j;
delete from movimientos where tipo in ('transferencia', 'ingreso');
update ajustes set ahorro_pct = 100, colchon = 100500;
select pg_temp.prueba('P8 colchón, porcentaje y redondeo a miles', (j->>'colchon')::numeric = 100500 and (j->>'ahorro')::numeric = 799000 and (j->>'libre')::numeric = 500, j) from pg_temp.p('2026-12-20') j;
update cuentas set saldo_inicial = 500000 where id = 3;
select pg_temp.prueba('P9 reparte el ahorro entre cuentas, sin tocar Nu', (j->>'ahorro')::numeric = 299000 and (j#>>'{desde,0,nombre}') = 'Banco' and json_array_length(j->'desde') = 1, j) from pg_temp.p('2026-12-20') j;
update ajustes set colchon = 0; update categorias set tope_mensual = 100000 where id = 1;
select pg_temp.prueba('P10 usa la segunda cuenta y deja el efectivo al final', (j->>'ahorro')::numeric = 610000 and (j#>>'{desde,0,monto}')::numeric = 400000 and (j#>>'{desde,1,monto}')::numeric = 210000 and (j#>>'{desde,1,nombre}') = 'Billetera', j) from pg_temp.p('2026-12-20') j;
select pg_temp.prueba('P11 tope agotado', (j#>>'{comida,para_gastar}')::numeric = 0 and (j#>>'{comida,queda_mes}')::numeric = 0, j) from pg_temp.p('2026-12-20') j;
update categorias set tope_mensual = 310000 where id = 1;
update cuentas set saldo_inicial = 0 where id in (1, 2); update cuentas set saldo_inicial = 300000 where id = 3;
select pg_temp.prueba('P12 si no alcanza, no sugiere ahorrar y reduce comidas', (j->>'ahorro')::numeric = 0 and (j->>'libre')::numeric = 0 and (j->>'faltante')::numeric = 150000 and (j#>>'{comida,para_gastar}')::numeric = 60000 and json_array_length(j->'desde') = 0, j) from pg_temp.p('2026-12-20') j;
update ajustes set cuenta_ahorro_id = null, categoria_comida_id = null; update cuentas set saldo_inicial = 2000000 where id = 3;
select pg_temp.prueba('P13 sin cuenta de ahorro ni categoría elegida', (j->>'cuenta_ahorro') is null and (j->>'comida') is null and (j->>'ahorro')::numeric = 0 and (j->>'libre')::numeric > 0, j) from pg_temp.p('2026-12-20') j;
do $$ begin update ajustes set ahorro_pct = 101; insert into r values ('P14 porcentaje inválido rechazado', false); exception when check_violation then insert into r values ('P14 porcentaje inválido rechazado', true); end $$;
select pg_temp.prueba('P15 permisos: anon no, app y Alexa sí', not has_function_privilege('anon', 'public.plan_dinero()', 'execute') and has_function_privilege('authenticated', 'public.plan_dinero()', 'execute') and has_function_privilege('service_role', 'public.plan_dinero()', 'execute'), null);
delete from ajustes;
select pg_temp.prueba('P16 sin fila de ajustes no falla', (j->>'ahorro_pct')::int = 50, j) from pg_temp.p('2026-12-20') j;
\i ../migrations/20261225_plan_dinero_revertir.sql
select pg_temp.prueba('P17 revertir', to_regprocedure('public.plan_dinero()') is null and not exists (select 1 from information_schema.columns where table_name = 'ajustes' and column_name = 'colchon'), null);
select case when ok then 'OK' else 'FALLA' end, n, case when not ok then dato end from r;
