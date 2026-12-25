-- Análisis de DeepSeek pedidos por voz (Alexa). Se guardan porque la IA puede tardar más
-- que los ~8 segundos que Alexa espera, y para que quede registro de qué datos se enviaron.
-- Solo crea una tabla nueva; no toca datos ni permisos existentes.
-- El propietario puede leerlos y borrarlos; crearlos o cambiarlos solo lo hace la función "alexa".
-- Reversible con 20261223_analisis_ia_revertir.sql.
create table public.analisis_ia (
  id bigint generated always as identity primary key,
  creado timestamptz not null default now(),
  origen text not null default 'alexa' check (origen in ('alexa', 'web')),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'listo', 'error')),
  datos_enviados jsonb not null,
  resumen text,
  modelo text,
  error text,
  check (estado <> 'listo' or resumen is not null)
);
create index analisis_ia_creado on public.analisis_ia (creado desc);

alter table public.analisis_ia enable row level security;
revoke all on public.analisis_ia from anon, authenticated;
grant select, delete on public.analisis_ia to authenticated;
grant select, insert, update on public.analisis_ia to service_role;

create policy propietario_lee on public.analisis_ia for select to authenticated using ((select public.es_propietario()));
create policy propietario_borra on public.analisis_ia for delete to authenticated using ((select public.es_propietario()));
