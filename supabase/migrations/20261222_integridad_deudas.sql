-- Fase 1 · Integridad de deudas (22 dic 2026)
-- Aditiva y reversible (ver 20261222_integridad_deudas_revertir.sql). No borra ni renombra nada.
-- 1) Un abono no puede superar el pendiente de la deuda.
-- 2) Ningún cambio de movimientos o de monto base puede dejar abonos mayores al total.
-- 3) No se puede cambiar Por Pagar / Por Cobrar si la deuda ya tiene movimientos.
-- 4) La deuda pasa a "saldada" sola cuando su pendiente llega a 0, y vuelve a "activa"
--    si un cambio en sus movimientos le devuelve saldo.

-- Pendiente "crudo" (puede ser negativo) de una deuda, opcionalmente sin contar un movimiento.
create or replace function public.deuda_pendiente(p_deuda bigint, p_excluir bigint default null, p_base numeric default null)
returns numeric language sql stable set search_path = '' as $$
  select coalesce(p_base, d.monto_base)
       + coalesce(sum(m.monto) filter (where m.deuda_rol = 'origen'), 0)
       - coalesce(sum(m.monto) filter (where m.deuda_rol = 'abono'), 0)
  from public.deudas d
  left join public.movimientos m on m.deuda_id = d.id and m.id is distinct from p_excluir
  where d.id = p_deuda
  group by d.id, d.monto_base
$$;

-- Disparador existente, ampliado con el control de sobreabono (lo demás queda igual).
create or replace function public.validar_mov_deuda() returns trigger language plpgsql set search_path = '' as $$
declare dir text; pend numeric;
begin
  if new.deuda_id is null then return new; end if;
  if new.tipo = 'transferencia' then raise exception 'Una transferencia no puede ser parte de una deuda'; end if;
  select direccion into dir from public.deudas where id = new.deuda_id;
  if (dir = 'debo' and ((new.deuda_rol = 'origen' and new.tipo <> 'ingreso') or (new.deuda_rol = 'abono' and new.tipo <> 'egreso')))
  or (dir = 'me_deben' and ((new.deuda_rol = 'origen' and new.tipo <> 'egreso') or (new.deuda_rol = 'abono' and new.tipo <> 'ingreso'))) then
    raise exception 'El tipo del movimiento no coincide con la deuda';
  end if;
  if new.deuda_rol = 'abono' then
    pend := public.deuda_pendiente(new.deuda_id, new.id);
    if new.monto > pend then
      raise exception 'El abono de % supera el pendiente de la deuda (%)', new.monto, greatest(pend, 0);
    end if;
  end if;
  if new.tercero_id is null then select tercero_id into new.tercero_id from public.deudas where id = new.deuda_id; end if;
  return new;
end $$;

-- Después de cada cambio en movimientos: revisa las deudas afectadas y ajusta su estado.
create or replace function public.sincronizar_estado_deuda() returns trigger language plpgsql set search_path = '' as $$
declare ids bigint[]; x bigint; pend numeric; tot numeric; est text;
begin
  ids := array_remove(array[case when tg_op <> 'INSERT' then old.deuda_id end, case when tg_op <> 'DELETE' then new.deuda_id end], null);
  foreach x in array coalesce((select array_agg(distinct i) from unnest(ids) i), '{}') loop
    select estado into est from public.deudas where id = x;
    continue when not found;
    pend := public.deuda_pendiente(x);
    if pend < 0 then raise exception 'Los abonos superarían el total de la deuda'; end if;
    select monto_base + coalesce((select sum(monto) from public.movimientos where deuda_id = x and deuda_rol = 'origen'), 0)
      into tot from public.deudas where id = x;
    if pend = 0 and tot > 0 and est <> 'saldada' then
      update public.deudas set estado = 'saldada' where id = x;
    elsif pend > 0 and est = 'saldada' then
      update public.deudas set estado = 'activa' where id = x;
    end if;
  end loop;
  return null;
end $$;

create trigger trg_sincronizar_estado_deuda
  after insert or update or delete on public.movimientos
  for each row execute function public.sincronizar_estado_deuda();

-- Antes de editar una deuda: protege dirección y monto base, y salda si queda en 0.
create or replace function public.proteger_deuda() returns trigger language plpgsql set search_path = '' as $$
declare pend numeric; tiene boolean;
begin
  tiene := exists (select 1 from public.movimientos where deuda_id = old.id);
  if new.direccion <> old.direccion and tiene then
    raise exception 'No se puede cambiar Por Pagar / Por Cobrar en una deuda que ya tiene movimientos';
  end if;
  pend := public.deuda_pendiente(old.id, null, new.monto_base);
  if pend < 0 then raise exception 'El monto base dejaría abonos mayores al total de la deuda'; end if;
  if pend = 0 and (tiene or new.monto_base > 0) and new.estado <> 'saldada' then new.estado := 'saldada'; end if;
  return new;
end $$;

create trigger trg_proteger_deuda
  before update on public.deudas
  for each row execute function public.proteger_deuda();
