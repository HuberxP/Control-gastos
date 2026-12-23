-- Jornada laboral (ESX). Solo crea tablas nuevas: no toca tablas existentes ni respaldos.
-- Reversible con 20261223_jornada_laboral_revertir.sql.
-- Los cálculos de horas extra y recargos se hacen en el código (src/lib/laboral.js).

-- 1) Configuración laboral: una sola fila (como "ajustes").
create table public.jornada_config (
  id               integer primary key default 1 check (id = 1),
  salario_base     numeric(14,0) not null default 0 check (salario_base >= 0),
  jornada_semanal  numeric(4,1) check (jornada_semanal is null or (jornada_semanal > 0 and jornada_semanal <= 60)), -- null = máximo legal vigente
  dias_laborales   smallint[] not null default '{1,2,3,4,5,6}', -- ISO: 1 = lunes … 7 = domingo
  pausa_min        smallint not null default 0 check (pausa_min between 0 and 240), -- descanso no remunerado por turno
  auxilio_transporte boolean not null default true,
  actualizado      timestamptz not null default now(),
  constraint dias_validos check (dias_laborales <@ '{1,2,3,4,5,6,7}'::smallint[] and cardinality(dias_laborales) between 1 and 7)
);

-- 2) Marcaciones: un turno = entrada + salida (salida vacía mientras el turno está abierto).
create table public.marcaciones (
  id        bigint generated always as identity primary key,
  entrada   timestamptz not null,
  salida    timestamptz,
  origen    text not null default 'boton' check (origen in ('boton', 'manual')),
  nota      text check (char_length(nota) <= 200),
  creado    timestamptz not null default now(),
  constraint salida_posterior check (salida is null or salida > entrada),
  constraint turno_maximo check (salida is null or salida - entrada <= interval '24 hours')
);
create index marcaciones_entrada_idx on public.marcaciones (entrada desc);
-- Solo puede haber un turno abierto a la vez.
create unique index marcaciones_un_turno_abierto on public.marcaciones ((true)) where salida is null;

-- Evita turnos que se crucen entre sí.
create or replace function public.validar_marcacion() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.marcaciones m
    where m.id <> coalesce(new.id, -1)
      and tstzrange(m.entrada, coalesce(m.salida, 'infinity'), '[)')
       && tstzrange(new.entrada, coalesce(new.salida, 'infinity'), '[)')
  ) then
    raise exception 'El turno se cruza con otro turno ya registrado';
  end if;
  return new;
end $$;
create trigger trg_validar_marcacion before insert or update on public.marcaciones
  for each row execute function public.validar_marcacion();

-- 3) Seguridad: mismo esquema que el resto (RLS + es_propietario), sin acceso para anon.
alter table public.jornada_config enable row level security;
alter table public.marcaciones   enable row level security;
create policy propietario_todo on public.jornada_config for all to authenticated
  using ((select public.es_propietario())) with check ((select public.es_propietario()));
create policy propietario_todo on public.marcaciones for all to authenticated
  using ((select public.es_propietario())) with check ((select public.es_propietario()));
revoke all on public.jornada_config, public.marcaciones from anon, public;
grant select, insert, update, delete on public.jornada_config, public.marcaciones to authenticated;
