-- Viajes planeados por voz con Airi: ruta, fechas, precios encontrados y el precio con que se hizo la cuenta.
-- Crea una tabla; no toca otras. Reversible con 20261228_viajes_revertir.sql (borra los viajes guardados).
create table public.viajes (
  id bigint generated always as identity primary key,
  creado timestamptz not null default now(),
  origen text not null check (length(origen) between 1 and 60),
  destino text not null check (length(destino) between 1 and 60),
  alias text check (alias in ('casa')), -- "mi casa": así no se vuelve a preguntar la ciudad
  ida date not null,
  regreso date check (regreso >= ida), -- null = solo ida
  transporte text check (transporte in ('bus', 'avion')), -- null = cualquiera
  estado text not null default 'manual' check (estado in ('manual', 'pendiente', 'listo', 'error')),
  opciones jsonb not null default '[]' check (jsonb_typeof(opciones) = 'array'), -- [{transporte, precio, empresa}]
  fuentes jsonb not null default '[]' check (jsonb_typeof(fuentes) = 'array'), -- [{url, titulo}]
  precio numeric check (precio > 0)
);

-- Seguridad: mismo esquema que el resto (RLS + es_propietario), sin acceso para anon.
alter table public.viajes enable row level security;
create policy propietario_todo on public.viajes for all to authenticated using ((select public.es_propietario())) with check ((select public.es_propietario()));
revoke all on public.viajes from anon, public;
grant select, insert, update, delete on public.viajes to authenticated;
grant select, insert, update on public.viajes to service_role; -- la función de Alexa
