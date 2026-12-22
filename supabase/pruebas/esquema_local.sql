-- Réplica mínima del esquema de producción (solo lo que tocan las deudas) para probar
-- migraciones en un PostgreSQL local con datos simulados. NO se ejecuta en producción.
create or replace function public.hoy_co() returns date language sql stable as $$ select (now() at time zone 'America/Bogota')::date $$;
create table public.cuentas (id bigint generated always as identity primary key, nombre text not null, tipo text default 'banco' not null, saldo_inicial numeric default 0 not null, color text default '#00B4FF' not null, activa boolean default true not null, orden integer default 0 not null, creado timestamptz default now() not null, banco text);
create table public.terceros (id bigint generated always as identity primary key, nombre text not null, nota text, activo boolean default true not null);
create table public.categorias (id bigint generated always as identity primary key, nombre text not null, tipo text default 'egreso' not null, tope_mensual numeric, icono text, activa boolean default true not null);
create table public.deudas (id bigint generated always as identity primary key, tercero_id bigint not null references public.terceros(id), direccion text not null check (direccion in ('debo','me_deben')), descripcion text, monto_base numeric default 0 not null check (monto_base >= 0), fecha date default public.hoy_co() not null, fecha_limite date, estado text default 'activa' not null check (estado in ('activa','pausada','saldada')), nota text, creado timestamptz default now() not null);
create table public.movimientos (id bigint generated always as identity primary key, fecha date default public.hoy_co() not null, tipo text not null check (tipo in ('ingreso','egreso','transferencia')), monto numeric not null check (monto > 0), cuenta_id bigint not null references public.cuentas(id), cuenta_destino_id bigint references public.cuentas(id), categoria_id bigint references public.categorias(id), tercero_id bigint references public.terceros(id), lugar text, descripcion text, deuda_id bigint references public.deudas(id) on delete set null, deuda_rol text check (deuda_rol in ('origen','abono')), recurrente_id bigint, origen text default 'web' not null, usuario text, creado timestamptz default now() not null,
  check ((tipo = 'transferencia') = (cuenta_destino_id is not null)), check (cuenta_destino_id is distinct from cuenta_id), check ((deuda_id is null) = (deuda_rol is null)));
create view public.v_deudas as SELECT d.id, d.tercero_id, d.direccion, d.descripcion, d.monto_base, d.fecha, d.fecha_limite, d.estado, d.nota, d.creado, t.nombre AS tercero,
  (d.monto_base + COALESCE(sum(m.monto) FILTER (WHERE m.deuda_rol = 'origen'), 0)) AS total,
  COALESCE(sum(m.monto) FILTER (WHERE m.deuda_rol = 'abono'), 0) AS abonado,
  GREATEST((d.monto_base + COALESCE(sum(m.monto) FILTER (WHERE m.deuda_rol = 'origen'), 0)) - COALESCE(sum(m.monto) FILTER (WHERE m.deuda_rol = 'abono'), 0), 0) AS pendiente,
  max(m.fecha) AS ultimo_movimiento
  FROM deudas d JOIN terceros t ON t.id = d.tercero_id LEFT JOIN movimientos m ON m.deuda_id = d.id GROUP BY d.id, t.nombre;
-- Versión actual (producción) del disparador
create or replace function public.validar_mov_deuda() returns trigger language plpgsql set search_path = '' as $$
declare dir text;
begin
  if new.deuda_id is null then return new; end if;
  if new.tipo = 'transferencia' then raise exception 'Una transferencia no puede ser parte de una deuda'; end if;
  select direccion into dir from public.deudas where id = new.deuda_id;
  if (dir = 'debo' and ((new.deuda_rol = 'origen' and new.tipo <> 'ingreso') or (new.deuda_rol = 'abono' and new.tipo <> 'egreso')))
  or (dir = 'me_deben' and ((new.deuda_rol = 'origen' and new.tipo <> 'egreso') or (new.deuda_rol = 'abono' and new.tipo <> 'ingreso'))) then
    raise exception 'El tipo del movimiento no coincide con la deuda';
  end if;
  if new.tercero_id is null then select tercero_id into new.tercero_id from public.deudas where id = new.deuda_id; end if;
  return new;
end $$;
create trigger trg_validar_mov_deuda before insert or update on public.movimientos for each row execute function public.validar_mov_deuda();
