-- PIN de 4 dígitos que Alexa pide antes de decir cifras o registrar movimientos. Sin PIN guardado, no lo pide.
-- Solo crea una tabla y cuatro funciones nuevas; no toca datos ni tablas existentes. Reversible con _revertir.
-- Se guarda el hash (bcrypt), nunca el PIN. Tres intentos fallidos lo bloquean 15 minutos, también en otra conversación.
create table public.alexa_pin (
  id              integer primary key default 1 check (id = 1),
  hash            text not null,
  intentos        smallint not null default 0,
  bloqueado_hasta timestamptz,
  actualizado     timestamptz not null default now()
);
-- Sin políticas ni permisos: ni la app lee la tabla. Solo se usa con las funciones de abajo.
alter table public.alexa_pin enable row level security;
revoke all on public.alexa_pin from anon, authenticated, public;

-- Para la app (solo el propietario). p_pin nulo quita el PIN.
create function public.guardar_pin_alexa(p_pin text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(public.es_propietario(), false) then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_pin is null then
    delete from public.alexa_pin where id = 1;
    return;
  end if;
  if p_pin !~ '^[0-9]{4}$' then raise exception 'El PIN debe tener 4 dígitos'; end if;
  insert into public.alexa_pin (id, hash) values (1, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)))
  on conflict (id) do update set hash = excluded.hash, intentos = 0, bloqueado_hasta = null, actualizado = now();
end $$;

create function public.tiene_pin_alexa() returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(public.es_propietario(), false) then raise exception 'No autorizado' using errcode = '42501'; end if;
  return exists (select 1 from public.alexa_pin);
end $$;

-- Para la función de Alexa (service_role).
create function public.estado_pin_alexa() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select case when bloqueado_hasta > now() then 'bloqueado' else 'activo' end from public.alexa_pin), 'sin_pin')
$$;

-- Devuelve 'ok', 'mal' o 'bloqueado'. El for update evita que dos solicitudes a la vez cuenten como un solo intento.
create function public.verificar_pin_alexa(p_pin text) returns text
language plpgsql security definer set search_path = '' as $$
declare f public.alexa_pin;
begin
  select * into f from public.alexa_pin where id = 1 for update;
  if not found then return 'mal'; end if;
  if f.bloqueado_hasta > now() then return 'bloqueado'; end if;
  if f.hash = extensions.crypt(coalesce(p_pin, ''), f.hash) then
    update public.alexa_pin set intentos = 0, bloqueado_hasta = null where id = 1;
    return 'ok';
  end if;
  if f.intentos >= 2 then
    update public.alexa_pin set intentos = 0, bloqueado_hasta = now() + interval '15 minutes' where id = 1;
    return 'bloqueado';
  end if;
  update public.alexa_pin set intentos = f.intentos + 1 where id = 1;
  return 'mal';
end $$;

revoke all on function public.guardar_pin_alexa(text), public.tiene_pin_alexa(), public.estado_pin_alexa(), public.verificar_pin_alexa(text) from public, anon, authenticated;
grant execute on function public.guardar_pin_alexa(text), public.tiene_pin_alexa() to authenticated;
grant execute on function public.estado_pin_alexa(), public.verificar_pin_alexa(text) to service_role;
