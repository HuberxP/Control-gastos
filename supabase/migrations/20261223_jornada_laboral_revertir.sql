-- Revierte 20261223_jornada_laboral.sql. OJO: borra las marcaciones y la configuración laboral.
drop trigger if exists trg_validar_marcacion on public.marcaciones;
drop function if exists public.validar_marcacion();
drop table if exists public.marcaciones;
drop table if exists public.jornada_config;
