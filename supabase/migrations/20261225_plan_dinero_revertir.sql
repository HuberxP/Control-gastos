drop function if exists public.plan_dinero();
alter table public.ajustes
  drop column if exists cuenta_ahorro_id,
  drop column if exists categoria_comida_id,
  drop column if exists ahorro_pct,
  drop column if exists colchon;
