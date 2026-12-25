-- Revierte 20261225_cierre_quincena.sql. No afecta datos: solo quita funciones de lectura.
drop function if exists public.cierre_quincena(integer);
drop function if exists public.inicio_quincena(date);
