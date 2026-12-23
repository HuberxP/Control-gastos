-- Pruebas locales de 20261223_jornada_laboral.sql con datos simulados. NO se ejecuta en producción.
-- Uso: psql -v ON_ERROR_STOP=0 -f escenarios_jornada.sql (en una base vacía).
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
end $$;
-- Simulación de es_propietario(): verdadero si la variable prueba.propietario = 'si'.
create or replace function public.es_propietario() returns boolean language sql stable as $$ select coalesce(current_setting('prueba.propietario', true), 'no') = 'si' $$;
grant usage on schema public to anon, authenticated;
\i ../migrations/20261223_jornada_laboral.sql

create temp table r (n text, ok boolean);
grant all on r to public;
create or replace function pg_temp.espera_error(sql text) returns boolean language plpgsql as $$
begin execute sql; return false; exception when others then return true; end $$;

-- J1 turno normal
insert into marcaciones (entrada, salida) values ('2026-12-01 07:00-05','2026-12-01 16:00-05');
insert into r select 'J1 turno normal', count(*)=1 from marcaciones;
-- J2 salida antes de entrada
insert into r select 'J2 salida anterior rechazada', pg_temp.espera_error($q$insert into marcaciones (entrada, salida) values ('2026-12-02 10:00-05','2026-12-02 09:00-05')$q$);
-- J3 turno de más de 24 h
insert into r select 'J3 turno > 24 h rechazado', pg_temp.espera_error($q$insert into marcaciones (entrada, salida) values ('2026-12-02 07:00-05','2026-12-03 08:00-05')$q$);
-- J4 turno cruzado
insert into r select 'J4 turno cruzado rechazado', pg_temp.espera_error($q$insert into marcaciones (entrada, salida) values ('2026-12-01 15:00-05','2026-12-01 18:00-05')$q$);
-- J5 turno contiguo permitido
insert into marcaciones (entrada, salida) values ('2026-12-01 16:00-05','2026-12-01 18:00-05');
insert into r select 'J5 turno contiguo permitido', count(*)=2 from marcaciones;
-- J6 un turno abierto
insert into marcaciones (entrada) values ('2026-12-05 07:00-05');
insert into r select 'J6 segundo turno abierto rechazado', pg_temp.espera_error($q$insert into marcaciones (entrada) values ('2026-12-06 07:00-05')$q$);
-- J7 cerrar turno abierto
update marcaciones set salida = '2026-12-05 15:00-05' where salida is null;
insert into r select 'J7 cerrar turno', count(*)=0 from marcaciones where salida is null;
-- J8 entrada posterior a turno abierto pero el abierto se cruza (infinito)
insert into marcaciones (entrada) values ('2026-12-10 07:00-05');
insert into r select 'J8 turno manual después de abierto rechazado', pg_temp.espera_error($q$insert into marcaciones (entrada, salida) values ('2026-12-11 07:00-05','2026-12-11 09:00-05')$q$);
delete from marcaciones where salida is null;
-- J9 config una sola fila y validaciones
insert into jornada_config (salario_base) values (1750905);
insert into r select 'J9 segunda fila de config rechazada', pg_temp.espera_error($q$insert into jornada_config (id, salario_base) values (2, 1)$q$);
insert into r select 'J10 día inválido rechazado', pg_temp.espera_error($q$update jornada_config set dias_laborales='{1,8}'$q$);
insert into r select 'J11 salario negativo rechazado', pg_temp.espera_error($q$update jornada_config set salario_base=-1$q$);
insert into r select 'J12 nota > 200 rechazada', pg_temp.espera_error($q$insert into marcaciones (entrada, salida, nota) values ('2026-12-20 07:00-05','2026-12-20 08:00-05', repeat('x',201))$q$);
-- J13-J15 permisos (RLS)
set role anon;
insert into r select 'J13 anon no puede leer', pg_temp.espera_error('select * from marcaciones');
reset role;
set role authenticated;
insert into r select 'J14 autenticado no propietario ve 0', (select count(*) from marcaciones)=0;
insert into r select 'J15 no propietario no puede insertar', pg_temp.espera_error($q$insert into marcaciones (entrada, salida) values ('2026-12-21 07:00-05','2026-12-21 08:00-05')$q$);
set prueba.propietario = 'si';
insert into r select 'J16 propietario ve sus turnos', (select count(*) from marcaciones)=3;
insert into r select 'J17 propietario puede insertar', not pg_temp.espera_error($q$insert into marcaciones (entrada, salida, origen) values ('2026-12-21 07:00-05','2026-12-21 08:00-05','manual')$q$);
reset prueba.propietario;
reset role;
insert into r select 'J18 RLS activo en ambas tablas', (select bool_and(relrowsecurity) from pg_class where relname in ('marcaciones','jornada_config'));
select n, case when ok then 'OK' else 'FALLA' end from r;
select count(*) filter (where ok) || '/' || count(*) as resultado from r;
