-- Nómina quincenal: valores con fecha de vigencia, conceptos con historial, ajustes por quincena y colillas escritas a mano.
-- Solo agrega tablas y columnas. No modifica ni borra marcaciones ni la configuración anterior (reglas_pago queda como estaba).
-- Reversible con 20261231_nomina_revertir.sql.
begin;

-- 1) Marcaciones: turno corregido por el usuario (vacío = el que sugiere la app) y si hubo día compensatorio (vacío = no se sabe).
alter table public.marcaciones
  add column turno text check (turno ~ '^([01][0-9]|2[0-3]):[0-5][0-9]-([01][0-9]|2[0-3]):[0-5][0-9]$'),
  add column compensatorio boolean;

-- 2) Opciones de cálculo (lista de turnos, regla de domingos, festivos…). Vacío = las de src/lib/nomina.js.
alter table public.jornada_config
  add column nomina jsonb not null default '{}'::jsonb
  constraint nomina_objeto check (jsonb_typeof(nomina) = 'object' and pg_column_size(nomina) <= 8192);

-- 3) Valores con vigencia: rige el de la fecha más reciente que ya empezó.
create table public.nomina_parametros (
  id     bigint generated always as identity primary key,
  clave  text not null check (clave ~ '^[a-z_]{2,40}$'),
  valor  numeric(14,2) not null check (valor >= 0),
  desde  date not null,
  unique (clave, desde)
);

-- 4) Ingresos y descuentos. Cada cambio agrega una versión y nunca se borra: así se conserva el historial.
create table public.nomina_conceptos (
  id      bigint generated always as identity primary key,
  nombre  text not null check (char_length(btrim(nombre)) between 1 and 40),
  tipo    text not null check (tipo in ('ingreso', 'descuento'))
);
create unique index nomina_conceptos_nombre on public.nomina_conceptos (lower(btrim(nombre)));

create table public.nomina_concepto_versiones (
  id           bigint generated always as identity primary key,
  concepto_id  bigint not null references public.nomina_conceptos(id) on delete cascade,
  desde        text not null check (desde ~ '^[0-9]{4}-(0[1-9]|1[0-2])-[12]$'), -- quincena por días trabajados
  valor        numeric(14,0) check (valor >= 0), -- vacío = sin configurar
  suma_base    boolean,
  aplica       text check (aplica in ('cada', 'q1', 'q2', 'elegidas')),
  quincenas    text[] not null default '{}',
  activo       boolean not null default true,
  creado       timestamptz not null default now(),
  constraint version_completa check (valor is null or (suma_base is not null and aplica is not null))
);
create index nomina_versiones_concepto on public.nomina_concepto_versiones (concepto_id);

-- 5) "Cambiar solo en esta quincena".
create table public.nomina_ajustes (
  concepto_id  bigint not null references public.nomina_conceptos(id) on delete cascade,
  quincena     text not null check (quincena ~ '^[0-9]{4}-(0[1-9]|1[0-2])-[12]$'),
  valor        numeric(14,0) not null check (valor >= 0),
  primary key (concepto_id, quincena)
);

-- 6) Lo pagado en cada colilla, escrito a mano: { concepto: valor }.
create table public.nomina_colillas (
  quincena  text primary key check (quincena ~ '^[0-9]{4}-(0[1-9]|1[0-2])-[12]$'),
  pagado    jsonb not null check (jsonb_typeof(pagado) = 'object' and pg_column_size(pagado) <= 8192)
);

-- 7) Crea o cambia un concepto y su versión en un solo paso. Usa los permisos de quien la llama (RLS).
create function public.guardar_concepto(p_id bigint, p_nombre text, p_tipo text, p_version jsonb) returns bigint
language plpgsql security invoker set search_path = '' as $$
declare v_id bigint := p_id;
begin
  if v_id is null then
    insert into public.nomina_conceptos (nombre, tipo) values (btrim(p_nombre), p_tipo) returning id into v_id;
  else
    update public.nomina_conceptos set nombre = btrim(p_nombre) where id = v_id;
    if not found then raise exception 'El concepto no existe'; end if;
  end if;
  insert into public.nomina_concepto_versiones (concepto_id, desde, valor, suma_base, aplica, quincenas, activo)
  values (v_id, p_version->>'desde', (p_version->>'valor')::numeric, (p_version->>'suma_base')::boolean, p_version->>'aplica',
    coalesce(array(select jsonb_array_elements_text(p_version->'quincenas')), '{}'), coalesce((p_version->>'activo')::boolean, true));
  return v_id;
end $$;
revoke all on function public.guardar_concepto(bigint, text, text, jsonb) from public, anon;
grant execute on function public.guardar_concepto(bigint, text, text, jsonb) to authenticated;

-- 8) Seguridad: mismo esquema que el resto (RLS + es_propietario), sin acceso para anon. Alexa (service_role) solo lee.
do $$ declare t text; begin
  foreach t in array array['nomina_parametros', 'nomina_conceptos', 'nomina_concepto_versiones', 'nomina_ajustes', 'nomina_colillas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy propietario_todo on public.%I for all to authenticated using ((select public.es_propietario())) with check ((select public.es_propietario()))', t);
    execute format('revoke all on public.%I from anon, authenticated, public', t);
    execute format('grant select on public.%I to service_role', t);
  end loop;
end $$;
grant select, insert, update, delete on public.nomina_parametros, public.nomina_ajustes, public.nomina_colillas to authenticated;
grant select, insert, update on public.nomina_conceptos to authenticated;
grant select, insert on public.nomina_concepto_versiones to authenticated; -- el historial no se edita ni se borra

-- 9) Valores iniciales, todos editables en Configuración. El salario sale de la configuración que ya existía.
insert into public.nomina_parametros (clave, valor, desde) values
  ('transporte_quincena', 124548, '2026-01-01'), ('transporte_quincena', 147127, '2027-01-01'),
  ('divisor', 220, '2025-07-15'), ('divisor', 210, '2026-07-15'),
  ('jornada_semanal', 44, '2025-07-15'), ('jornada_semanal', 42, '2026-07-15'),
  ('horas_dia', 8, '2025-01-01'), ('noche_inicio', 19, '2025-12-25'), ('noche_fin', 6, '2025-01-01'),
  ('recargo_dominical', 80, '2025-07-01'), ('recargo_dominical', 90, '2026-07-01'), ('recargo_dominical', 100, '2027-07-01'),
  ('recargo_nocturno', 35, '2025-01-01'), ('recargo_nocturno_dominical_empresa', 30, '2025-01-01'),
  ('extra_diurna', 25, '2025-01-01'), ('extra_nocturna', 75, '2025-01-01'),
  ('salud', 4, '2025-01-01'), ('pension', 4, '2025-01-01'),
  ('minutos_hora_adicional', 45, '2025-01-01'), ('extras_semana', 12, '2025-01-01');
insert into public.nomina_parametros (clave, valor, desde)
  select 'salario_mensual', salario_base, '2026-01-01' from public.jornada_config where salario_base > 0;

-- Conceptos iniciales, sin valor: la app los muestra como "sin configurar".
with c as (
  insert into public.nomina_conceptos (nombre, tipo) values
    ('Descuento casino', 'descuento'), ('Bonificación KPI', 'ingreso'), ('Prima legal', 'ingreso'), ('Otros ingresos', 'ingreso'), ('Otros descuentos', 'descuento')
  returning id, nombre
)
insert into public.nomina_concepto_versiones (concepto_id, desde, suma_base, aplica)
  select c.id, '2000-01-1', v.suma_base, v.aplica
  from c join (values ('Descuento casino', false, 'cada'), ('Bonificación KPI', null, null), ('Prima legal', false, 'elegidas'), ('Otros ingresos', null, 'cada'), ('Otros descuentos', false, 'cada')) v (nombre, suma_base, aplica) using (nombre);

commit;
