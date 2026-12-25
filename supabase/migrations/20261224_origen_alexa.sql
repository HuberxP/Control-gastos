-- Permite origen = 'alexa' en los movimientos dictados por voz. No cambia filas ni permisos. Reversible con _revertir.
alter table public.movimientos drop constraint if exists movimientos_origen_check;
alter table public.movimientos add constraint movimientos_origen_check
  check (origen in ('web', 'telegram', 'auto', 'migracion', 'alexa'));
