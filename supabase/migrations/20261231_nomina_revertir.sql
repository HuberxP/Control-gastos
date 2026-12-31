-- Quita la nómina quincenal. Las marcaciones se conservan; se pierden los valores, conceptos, ajustes y colillas escritos allí.
begin;
drop function if exists public.guardar_concepto(bigint, text, text, jsonb);
drop table if exists public.nomina_colillas, public.nomina_ajustes, public.nomina_concepto_versiones, public.nomina_conceptos, public.nomina_parametros;
alter table public.jornada_config drop column if exists nomina;
alter table public.marcaciones drop column if exists turno, drop column if exists compensatorio;
commit;
