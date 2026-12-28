-- Pruebas locales de 20261228_despensa.sql, 20261228_despensa_secciones.sql, 20261228_recetas_favoritas.sql y 20261228_cocina.sql con datos simulados. NO se ejecuta en producción.
-- Uso: psql -f escenarios_despensa.sql (en una base vacía).
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role bypassrls; end if;
end $$;
create or replace function public.es_propietario() returns boolean language sql stable as $$ select coalesce(current_setting('prueba.propietario', true), 'no') = 'si' $$;
grant usage on schema public to anon, authenticated, service_role;
\i ../migrations/20261228_despensa.sql
\i ../migrations/20261228_despensa_secciones.sql
\i ../migrations/20261228_recetas_favoritas.sql
\i ../migrations/20261228_cocina.sql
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
delete from despensa; delete from mercado;
select agregar_despensa('[{"nombre":"Leche","cantidad":1000,"unidad":"ml","vence":"2027-01-02","seccion":"nevera"},{"nombre":"Sal"},{"nombre":"Pan","cantidad":0}]');
insert into r select 'D14 secciones y cero', (select seccion from despensa where clave='leche') = 'nevera' and (select seccion from despensa where clave='sal') = 'otros' and (select cantidad from despensa where clave='pan') = 0;
insert into r select 'D15 sección desconocida y negativo rechazados', pg_temp.espera_error($q$select agregar_despensa('[{"nombre":"X","seccion":"patio"}]')$q$) and pg_temp.espera_error($q$select agregar_despensa('[{"nombre":"X","cantidad":-1}]')$q$);
update despensa set cantidad = 0 where clave = 'leche';
select agregar_despensa('[{"nombre":"leche","cantidad":2,"unidad":"unidad"}]');
insert into r select 'D16 lo agotado empieza de nuevo y conserva la sección', cantidad = 2 and unidad = 'unidad' and vence is null and seccion = 'nevera' from despensa where clave='leche';
select agregar_mercado('[{"nombre":"Queso","cantidad":100,"unidad":"g","seccion":"nevera","para":"Arepas"}]');
select agregar_mercado('[{"nombre":"Queso","cantidad":50,"unidad":"g","para":"Pasta"}]');
select agregar_mercado('[{"nombre":"Queso","cantidad":50,"unidad":"g","para":"Pasta"},{"nombre":"Té"}]');
insert into r select 'D17 junta las comidas sin repetir', para = 'Arepas, Pasta' and cantidad = 200 from mercado where clave='queso';
insert into r select 'D18 sin comida queda vacío', para is null from mercado where clave='te';
update mercado set comprado = true;
select guardar_compras();
insert into r select 'D19 lo comprado llega a su sección', (select seccion from despensa where clave='queso') = 'nevera' and (select seccion from despensa where clave='te') = 'otros';
insert into recetas (modo, nombre, datos) values ('ahorro', 'A', '{}'), ('libre', 'B', '{}');
select elegir_receta(id) from recetas where nombre = 'A'; select elegir_receta(id) from recetas where nombre = 'B';
insert into r select 'R1 una sola elegida', string_agg(nombre, ',') = 'B' from recetas where elegida;
insert into r select 'R2 receta inexistente no cambia nada', pg_temp.espera_error('select elegir_receta(999)') and (select elegida from recetas where nombre = 'B');
insert into r select 'R3 no admite dos elegidas', pg_temp.espera_error('update recetas set elegida = true');
update recetas set paso = 2 where elegida;
insert into r select 'R3b guarda el paso y no admite cero', (select paso from recetas where elegida) = 2 and pg_temp.espera_error('update recetas set paso = 0');
select elegir_receta(null);
insert into r select 'R4 se puede quitar', not exists (select 1 from recetas where elegida or paso is not null);
update recetas set favorita = true where nombre = 'A';
select elegir_receta(id) from recetas where nombre = 'A';
update recetas set hechos = '{1,2}', paso = 3, chat = '[{"de":"usuario","texto":"hola"}]' where nombre = 'A';
select elegir_receta(id) from recetas where nombre = 'A';
insert into r select 'C1 volver a elegir la misma conserva el avance', hechos = '{1,2}' and paso = 3 and jsonb_array_length(chat) = 1 from recetas where nombre = 'A';
select elegir_receta(id) from recetas where nombre = 'B';
insert into r select 'C2 cambiar de receta olvida el avance', hechos = '{}' and paso is null and chat = '[]' from recetas where nombre = 'A';
insert into r select 'C3 la charla debe ser una lista', pg_temp.espera_error($q$update recetas set chat = '{}'$q$);
select marcar_preparada(id) from recetas where nombre = 'B'; select marcar_preparada(id) from recetas where nombre = 'B';
insert into r select 'C4 una fila por día, en hora de Colombia, y termina la receta', count(*) = 1 and min(fecha) = (now() at time zone 'America/Bogota')::date and not exists (select 1 from recetas where elegida) from recetas_preparadas;
insert into r select 'C5 receta inexistente rechazada', pg_temp.espera_error('select marcar_preparada(999)');
insert into recetas (modo, nombre, datos) values ('libre', 'Z', '{}'); select marcar_preparada(id) from recetas where nombre = 'Z'; delete from recetas where nombre = 'Z';
insert into r select 'C6 eliminar la receta conserva el historial', receta_id is null from recetas_preparadas where nombre = 'Z';
reset role; set role service_role;
select elegir_receta(id) from recetas where nombre = 'A'; select agregar_mercado('[{"nombre":"Ajo"}]');
insert into recetas (modo, nombre, datos) values ('libre', 'C', '{}');
insert into r select 'R5 Alexa lee, elige, guarda y agrega a la lista', (select count(*) from recetas) = 3 and (select elegida and favorita from recetas where nombre = 'A') and exists (select 1 from mercado where clave = 'ajo') and (select count(*) from despensa) > 0;
update recetas set hechos = '{1}', paso = 2 where nombre = 'A'; select marcar_preparada(id) from recetas where nombre = 'A';
insert into r select 'C7 Alexa marca pasos y lee el historial', count(*) = 3 from recetas_preparadas;
reset role; set role anon;
insert into r select 'C8 anon no ve ni anota', pg_temp.espera_error('select * from recetas_preparadas') and pg_temp.espera_error('select marcar_preparada(1)');
insert into r select 'R6 anon no puede elegir', pg_temp.espera_error('select elegir_receta(null)');
reset role; set role authenticated;
set prueba.propietario = 'no';
insert into r select 'D20 no propietario ve 0', (select count(*) from despensa) + (select count(*) from mercado) + (select count(*) from recetas_preparadas) = 0;
reset role;
select elegir_receta(id) from recetas where nombre = 'A';
\i ../migrations/20261228_cocina_revertir.sql
select elegir_receta(id) from recetas where nombre = 'B';
insert into r select 'C9 revertir cocina', to_regclass('public.recetas_preparadas') is null and (select string_agg(nombre, ',') = 'B' from recetas where elegida) and count(*) = 3 from recetas;
\i ../migrations/20261228_recetas_favoritas_revertir.sql
insert into r select 'R7 revertir favoritas', count(*) = 3 and to_regprocedure('public.elegir_receta(bigint)') is null from recetas;
\i ../migrations/20261228_despensa_secciones_revertir.sql
insert into r select 'D21 revertir secciones', (select cantidad is null from despensa where clave='pan') and not exists (select 1 from information_schema.columns where table_name in ('despensa','mercado') and column_name in ('seccion','para'));
\i ../migrations/20261228_despensa_revertir.sql
insert into r select 'D22 revertir', to_regclass('public.despensa') is null and to_regclass('public.mercado') is null and to_regprocedure('public.clave_producto(text)') is null;
select case when ok then 'OK' else 'FALLA' end, n from r;
