-- Revierte 20261228_despensa.sql. Borra lo guardado en despensa, recetas, lista y precios; nada más.
drop function public.guardar_compras();
drop function public.agregar_mercado(jsonb);
drop function public.agregar_despensa(jsonb);
drop table public.consultas_precios, public.mercado, public.recetas, public.despensa;
drop function public.clave_producto(text);
