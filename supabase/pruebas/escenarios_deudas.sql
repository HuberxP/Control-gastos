-- Escenarios simulados de la Fase 1. Se ejecutan en una base LOCAL con esquema_local.sql + la migración.
-- Cada bloque imprime OK o FALLA. Datos 100 % ficticios.
\set ON_ERROR_STOP off
insert into cuentas (nombre) values ('Cuenta A');
insert into terceros (nombre) values ('Persona 1'), ('Persona 2');
insert into categorias (nombre) values ('Comidas');

create or replace function pg_temp.ok(c boolean, n text) returns void language plpgsql as $$
begin raise notice '% %', case when c then 'OK   ' else 'FALLA' end, n; end $$;
create or replace function pg_temp.falla_con(sql text, n text) returns void language plpgsql as $$
begin execute sql; raise notice 'FALLA % (no lanzó error)', n;
exception when others then raise notice 'OK    % -> %', n, sqlerrm; end $$;

-- E1: préstamo dado (me_deben) de 100.000 con abonos parciales
insert into deudas (tercero_id, direccion) values (1, 'me_deben');                -- id 1, base 0
insert into movimientos (tipo, monto, cuenta_id, deuda_id, deuda_rol) values ('egreso', 100000, 1, 1, 'origen');
insert into movimientos (tipo, monto, cuenta_id, deuda_id, deuda_rol) values ('ingreso', 30000, 1, 1, 'abono');
select pg_temp.ok((select pendiente = 70000 and estado = 'activa' from v_deudas where id = 1), 'E1 abono parcial deja 70.000 activa');

-- E2: sobreabono rechazado
select pg_temp.falla_con($$insert into movimientos (tipo, monto, cuenta_id, deuda_id, deuda_rol) values ('ingreso', 80000, 1, 1, 'abono')$$, 'E2 sobreabono rechazado');
select pg_temp.ok((select abonado = 30000 from v_deudas where id = 1), 'E2 el abonado no cambió');

-- E3: abono exacto salda automáticamente
insert into movimientos (tipo, monto, cuenta_id, deuda_id, deuda_rol) values ('ingreso', 70000, 1, 1, 'abono');
select pg_temp.ok((select pendiente = 0 and estado = 'saldada' from v_deudas where id = 1), 'E3 abono exacto deja saldada');

-- E4: borrar un abono reactiva
delete from movimientos where deuda_id = 1 and deuda_rol = 'abono' and monto = 70000;
select pg_temp.ok((select pendiente = 70000 and estado = 'activa' from v_deudas where id = 1), 'E4 borrar abono reactiva con 70.000');

-- E5: editar un abono para que supere el pendiente se rechaza; editarlo dentro del límite se acepta
select pg_temp.falla_con($$update movimientos set monto = 120000 where id = 2$$, 'E5 editar abono a 120.000 rechazado');
update movimientos set monto = 50000 where id = 2;
select pg_temp.ok((select pendiente = 50000 from v_deudas where id = 1), 'E5 editar abono a 50.000 deja 50.000');

-- E6: cambiar dirección con movimientos se rechaza; sin movimientos se permite
select pg_temp.falla_con($$update deudas set direccion = 'debo' where id = 1$$, 'E6 cambio de dirección con movimientos rechazado');
insert into deudas (tercero_id, direccion, monto_base) values (2, 'debo', 200000);  -- id 2, sin movimientos
update deudas set direccion = 'me_deben' where id = 2;
update deudas set direccion = 'debo' where id = 2;
select pg_temp.ok((select direccion = 'debo' from deudas where id = 2), 'E6 cambio de dirección sin movimientos permitido');

-- E7: deuda pausada acepta abonos y se salda al llegar a 0
update deudas set estado = 'pausada' where id = 2;
insert into movimientos (tipo, monto, cuenta_id, deuda_id, deuda_rol) values ('egreso', 150000, 1, 2, 'abono');
select pg_temp.ok((select pendiente = 50000 and estado = 'pausada' from v_deudas where id = 2), 'E7 abono a pausada la mantiene pausada');
insert into movimientos (tipo, monto, cuenta_id, deuda_id, deuda_rol) values ('egreso', 50000, 1, 2, 'abono');
select pg_temp.ok((select pendiente = 0 and estado = 'saldada' from v_deudas where id = 2), 'E7 pausada se salda al llegar a 0');

-- E8: bajar el monto base por debajo de lo abonado se rechaza
select pg_temp.falla_con($$update deudas set monto_base = 100000 where id = 2$$, 'E8 monto base menor que lo abonado rechazado');

-- E9: borrar el origen cuando hay abonos se rechaza (abonos > total)
select pg_temp.falla_con($$delete from movimientos where deuda_id = 1 and deuda_rol = 'origen'$$, 'E9 borrar origen con abonos rechazado');

-- E10: saldar a mano con pendiente (condonar) se respeta; un nuevo préstamo la reactiva
update deudas set estado = 'saldada' where id = 1;
select pg_temp.ok((select estado = 'saldada' and pendiente = 50000 from v_deudas where id = 1), 'E10 saldar a mano se respeta');
insert into movimientos (tipo, monto, cuenta_id, deuda_id, deuda_rol) values ('egreso', 20000, 1, 1, 'origen');
select pg_temp.ok((select estado = 'activa' and pendiente = 70000 from v_deudas where id = 1), 'E10 nuevo préstamo reactiva');

-- E11: tipo equivocado sigue rechazándose (regla existente)
select pg_temp.falla_con($$insert into movimientos (tipo, monto, cuenta_id, deuda_id, deuda_rol) values ('egreso', 1000, 1, 1, 'abono')$$, 'E11 tipo equivocado rechazado');

-- E12: movimientos sin deuda y transferencias no se ven afectados
insert into cuentas (nombre) values ('Cuenta B');
insert into movimientos (tipo, monto, cuenta_id, categoria_id) values ('egreso', 15000, 1, 1);
insert into movimientos (tipo, monto, cuenta_id, cuenta_destino_id) values ('transferencia', 10000, 1, 2);
select pg_temp.ok((select count(*) = 2 from movimientos where deuda_id is null), 'E12 gasto normal y transferencia se guardan');

-- E13: préstamo nuevo con base 0 (flujo del formulario) no queda saldado antes de su origen
insert into deudas (tercero_id, direccion) values (2, 'me_deben');                 -- id 3
update deudas set descripcion = 'prueba' where id = 3;
select pg_temp.ok((select estado = 'activa' from deudas where id = 3), 'E13 deuda nueva sin movimientos sigue activa al editarla');
