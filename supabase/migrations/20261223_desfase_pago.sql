-- Desfase de pago: en cuántas quincenas después se pagan las horas extra y recargos de una quincena.
-- 0 = en la misma quincena, 1 = en la siguiente (por defecto), 2 = dos quincenas después.
-- Solo agrega una columna con valor por defecto; no toca datos. Reversible con _revertir.
alter table public.jornada_config
  add column if not exists desfase_pago smallint not null default 1 check (desfase_pago between 0 and 2);
