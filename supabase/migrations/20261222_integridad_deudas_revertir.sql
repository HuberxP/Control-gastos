-- Revierte 20261222_integridad_deudas.sql: deja el disparador de movimientos como estaba.
drop trigger if exists trg_proteger_deuda on public.deudas;
drop trigger if exists trg_sincronizar_estado_deuda on public.movimientos;
drop function if exists public.proteger_deuda();
drop function if exists public.sincronizar_estado_deuda();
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
drop function if exists public.deuda_pendiente(bigint, bigint, numeric);
