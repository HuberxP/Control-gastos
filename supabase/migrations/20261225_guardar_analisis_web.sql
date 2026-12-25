-- Guarda en analisis_ia los análisis pedidos en la app, para releerlos sin volver a enviar datos a DeepSeek.
-- Solo crea una función: no toca datos ni cambia los permisos de la tabla, que sigue sin permitir
-- insertar ni modificar desde la app. La función solo atiende al propietario y solo agrega análisis terminados.
-- Reversible con 20261225_guardar_analisis_web_revertir.sql.
create function public.guardar_analisis_web(p_datos jsonb, p_resumen text, p_modelo text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare nuevo bigint;
begin
  if not public.es_propietario() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_datos is null or coalesce(btrim(p_resumen), '') = '' then raise exception 'El análisis está vacío'; end if;
  if length(p_resumen) > 20000 or length(p_datos::text) > 40000 then raise exception 'El análisis es demasiado grande'; end if;
  insert into public.analisis_ia (origen, estado, datos_enviados, resumen, modelo)
  values ('web', 'listo', p_datos, p_resumen, left(p_modelo, 100)) returning id into nuevo;
  return nuevo;
end $$;
revoke all on function public.guardar_analisis_web(jsonb, text, text) from public, anon;
grant execute on function public.guardar_analisis_web(jsonb, text, text) to authenticated;
