-- Conserva los movimientos dictados por voz; solo se marcan como 'web' para cumplir la regla anterior.
update public.movimientos set origen = 'web' where origen = 'alexa';
alter table public.movimientos drop constraint if exists movimientos_origen_check;
alter table public.movimientos add constraint movimientos_origen_check
  check (origen in ('web', 'telegram', 'auto', 'migracion'));
