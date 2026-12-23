-- Reglas de pago de la empresa (porcentajes por tipo de hora, divisor del valor hora, aportes y bonos o descuentos fijos).
-- Se guardan como JSON en la fila única de jornada_config. Vacío ('{}') = todo según la ley.
-- Solo agrega una columna con valor por defecto; no toca datos ni permisos (la tabla ya tiene RLS con es_propietario()).
-- Reversible con 20261223_reglas_pago_revertir.sql.
alter table public.jornada_config
  add column if not exists reglas_pago jsonb not null default '{}'::jsonb
  constraint reglas_pago_objeto check (jsonb_typeof(reglas_pago) = 'object' and pg_column_size(reglas_pago) <= 8192);
