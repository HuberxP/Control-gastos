-- Tono de la IA: 'formal' (por defecto) o 'cercano'. Lo usan el Asesor IA, la colilla y Alexa.
-- Solo agrega una columna con valor por defecto a "ajustes"; no toca datos ni permisos. Reversible con _revertir.
alter table public.ajustes
  add column if not exists tono_ia text not null default 'formal' check (tono_ia in ('formal', 'cercano'));
