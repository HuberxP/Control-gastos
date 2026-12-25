-- Pruebas locales de 20261224_tono_ia.sql y 20261224_origen_alexa.sql con datos simulados. NO se ejecuta en producción.
-- Uso: psql -f escenarios_alexa.sql (en una base vacía).
\i esquema_local.sql
alter table public.movimientos add constraint movimientos_origen_check check (origen in ('web', 'telegram', 'auto', 'migracion'));
create table public.ajustes (id integer primary key default 1 check (id = 1), recordatorios boolean not null default true);
insert into ajustes default values;
insert into cuentas (nombre) values ('Banco A');
insert into movimientos (tipo, monto, cuenta_id) values ('egreso', 100, 1);
create temp table r (n text, ok boolean);
create or replace function pg_temp.espera_error(sql text) returns boolean language plpgsql as $$
begin execute sql; return false; exception when others then return true; end $$;

insert into r select 'T1 antes: alexa rechazado', pg_temp.espera_error($q$insert into movimientos (tipo, monto, cuenta_id, origen) values ('egreso', 1, 1, 'alexa')$q$);
\i ../migrations/20261224_tono_ia.sql
\i ../migrations/20261224_origen_alexa.sql
insert into r select 'T2 tono por defecto formal', (select tono_ia from ajustes) = 'formal';
update ajustes set tono_ia = 'cercano';
insert into r select 'T3 tono inválido rechazado', pg_temp.espera_error($q$update ajustes set tono_ia = 'grosero'$q$);
insert into movimientos (tipo, monto, cuenta_id, origen) values ('egreso', 20000, 1, 'alexa');
insert into r select 'T4 alexa aceptado con fecha de hoy', (select fecha from movimientos where origen = 'alexa') = public.hoy_co();
insert into r select 'T5 origen inventado rechazado', pg_temp.espera_error($q$insert into movimientos (tipo, monto, cuenta_id, origen) values ('egreso', 1, 1, 'x')$q$);
\i ../migrations/20261224_origen_alexa_revertir.sql
\i ../migrations/20261224_tono_ia_revertir.sql
insert into r select 'T6 revertir conserva los movimientos', count(*) = 2 and sum(monto) = 20100 from movimientos;
insert into r select 'T7 revertir quita la columna', not exists (select 1 from information_schema.columns where table_name = 'ajustes' and column_name = 'tono_ia');
select case when ok then 'OK' else 'FALLA' end, n from r order by n;
