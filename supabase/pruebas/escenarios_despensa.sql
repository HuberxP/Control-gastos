-- Pruebas locales de 20261228_despensa.sql con datos simulados. NO se ejecuta en producción.
-- Uso: psql -f escenarios_despensa.sql (en una base vacía).
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role bypassrls; end if;
end $$;
create or replace function public.es_propietario() returns boolean language sql stable as $$ select coalesce(current_setting('prueba.propietario', true), 'no') = 'si' $$;
grant usage on schema public to anon, authenticated, service_role;
\i ../migrations/20261228_despensa.sql
create temp table r (n text, ok boolean);
grant all on r to public;
create or replace function pg_temp.espera_error(sql text) returns boolean language plpgsql as $$
begin execute sql; return false; exception when others then return true; end $$;

set role anon;
insert into r select 'D1 anon no lee ni ejecuta', pg_temp.espera_error('select * from despensa') and pg_temp.espera_error('select guardar_compras()');
reset role;
set role authenticated;
insert into r select 'D2 no propietario no escribe', pg_temp.espera_error($q$select agregar_despensa('[{"nombre":"Arroz"}]')$q$)
  and pg_temp.espera_error($q$select agregar_mercado('[{"nombre":"Arroz"}]')$q$) and pg_temp.espera_error($q$insert into recetas (modo, nombre, datos) values ('ahorro','x','{}')$q$)
  and pg_temp.espera_error($q$insert into consultas_precios (clave) values ('x')$q$);
set prueba.propietario = 'si';
select agregar_despensa('[{"nombre":"Arroz","cantidad":500,"unidad":"g"},{"nombre":"Ajo"},{"nombre":"Plátano","cantidad":2,"unidad":"unidad","vence":"2027-01-05"}]');
select agregar_despensa('[{"nombre":" ARROZ ","cantidad":500,"unidad":"g"},{"nombre":"platano","cantidad":3,"unidad":"unidad","vence":"2027-01-03"}]');
insert into r select 'D3 mismo producto suma, sin importar tildes', count(*) = 3 from despensa;
insert into r select 'D4 cantidades y vencimiento más cercano', (select cantidad from despensa where clave='arroz') = 1000 and (select cantidad = 5 and vence = '2027-01-03' from despensa where clave='platano');
select agregar_despensa('[{"nombre":"Arroz","cantidad":2,"unidad":"unidad"}]');
insert into r select 'D5 unidades distintas quedan sin medir', cantidad is null and unidad = 'g' from despensa where clave='arroz';
insert into r select 'D6 unidad desconocida rechazada', pg_temp.espera_error($q$select agregar_despensa('[{"nombre":"Sal","unidad":"kg"}]')$q$);
select agregar_mercado('[{"nombre":"Papa","cantidad":500,"unidad":"g"},{"nombre":"Ajo","cantidad":3,"unidad":"unidad"},{"nombre":"Leche","cantidad":1000,"unidad":"ml"}]');
select agregar_mercado('[{"nombre":"papa","cantidad":250,"unidad":"g"}]');
insert into r select 'D7 la lista suma', cantidad = 750 from mercado where clave='papa';
update mercado set comprado = true where clave in ('papa','ajo');
insert into r select 'D8 pasa solo lo comprado', guardar_compras() = 2;
insert into r select 'D9 queda lo pendiente en la lista', count(*) = 1 and min(clave) = 'leche' from mercado;
insert into r select 'D10 llega a la despensa', (select cantidad from despensa where clave='papa') = 750 and (select cantidad is null from despensa where clave='ajo');
insert into r select 'D11 sin compras no hace nada', guardar_compras() = 0;
update mercado set comprado = true;
select agregar_mercado('[{"nombre":"Leche","cantidad":500,"unidad":"ml"}]');
insert into r select 'D12 volver a pedir algo comprado empieza de nuevo', cantidad = 500 and not comprado from mercado;
select agregar_mercado('[{"nombre":"Queso","cantidad":100,"unidad":"g"},{"nombre":"queso","cantidad":150,"unidad":"g"}]');
insert into r select 'D13 repetido en el mismo envío también suma', cantidad = 250 from mercado where clave='queso';
set prueba.propietario = 'no';
insert into r select 'D14 no propietario ve 0', (select count(*) from despensa) + (select count(*) from mercado) = 0;
reset role;
\i ../migrations/20261228_despensa_revertir.sql
insert into r select 'D15 revertir', to_regclass('public.despensa') is null and to_regclass('public.mercado') is null and to_regprocedure('public.clave_producto(text)') is null;
select case when ok then 'OK' else 'FALLA' end, n from r;
