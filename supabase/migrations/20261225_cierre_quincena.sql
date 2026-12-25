-- Cierre de quincena (ESX): cuánto ganó, gastó y ahorró en una quincena frente a la anterior.
-- Agrega dos funciones de solo lectura; no cambia tablas, datos ni permisos existentes.
-- La app y Alexa llaman la misma función, así siempre dicen las mismas cifras.
-- Requiere 20261225_plan_dinero.sql (usa ajustes.cuenta_ahorro_id). Reversible con 20261225_cierre_quincena_revertir.sql.

-- Día en que empieza la quincena de un pago (el 15 o el último día del mes).
-- Si la nómina llegó hasta 5 días antes, empieza ese día: la misma regla de plan_dinero().
create or replace function public.inicio_quincena(p_pago date) returns date
language sql stable set search_path to '' as $$
  select least(p_pago, (select min(m.fecha) from public.movimientos m join public.categorias c on c.id = m.categoria_id
    where m.tipo = 'ingreso' and m.deuda_id is null and lower(c.nombre) in ('nómina', 'nomina')
      and m.fecha between p_pago - 5 and least(p_pago, public.hoy_co())));
$$;

-- p_atras: 0 = quincena en curso, 1 = última cerrada, 2 = la anterior a esa…
-- Sin p_atras: la última cerrada si tiene movimientos; si no, la que está en curso.
create or replace function public.cierre_quincena(p_atras integer default null) returns json
language plpgsql stable set search_path to '' as $$
declare
  hoy date := public.hoy_co();
  fin_mes date := (date_trunc('month', hoy) + interval '1 month - 1 day')::date;
  primero date := (select min(fecha) from public.movimientos);
  v_atras int := least(greatest(coalesce(p_atras, 1), 0), 240);
  ahorro_id bigint := (select cuenta_ahorro_id from public.ajustes where id = 1);
  pago date; siguiente date;
  ini date; fin date; hasta date; ini_ant date; fin_ant date; hasta_ant date;
  actual json; anterior json; cats json;
begin
  -- Pago con el que empezó la quincena en curso, y el que sigue.
  pago := case when extract(day from hoy) < 15 then date_trunc('month', hoy)::date - 1 when hoy < fin_mes then date_trunc('month', hoy)::date + 14 else fin_mes end;
  siguiente := case when extract(day from pago) = 15 then fin_mes else pago + 15 end;
  if public.inicio_quincena(siguiente) <= hoy then
    pago := siguiente;
    siguiente := case when extract(day from pago) = 15 then (date_trunc('month', pago) + interval '1 month - 1 day')::date else pago + 15 end;
  end if;

  if p_atras is null and not exists (select 1 from public.movimientos
      where fecha >= public.inicio_quincena(case when extract(day from pago) = 15 then pago - 15 else date_trunc('month', pago)::date + 14 end)
        and fecha < public.inicio_quincena(pago)) then
    v_atras := 0;
  end if;
  for i in 1..v_atras loop
    siguiente := pago;
    pago := case when extract(day from pago) = 15 then pago - 15 else date_trunc('month', pago)::date + 14 end;
  end loop;

  ini := public.inicio_quincena(pago);
  fin := public.inicio_quincena(siguiente) - 1;
  hasta := least(fin, hoy);
  ini_ant := public.inicio_quincena(case when extract(day from pago) = 15 then pago - 15 else date_trunc('month', pago)::date + 14 end);
  fin_ant := ini - 1;
  -- Una quincena en curso se compara con los mismos días de la anterior, no con la anterior completa.
  hasta_ant := case when v_atras = 0 then least(fin_ant, ini_ant + (hasta - ini)) else fin_ant end;

  -- Ganado y gastado no incluyen préstamos ni deudas (igual que el resto de la app): van aparte.
  -- Ahorrado es lo que pasó a la cuenta de ahorro menos lo que sacó de ella con transferencias.
  -- Balance es cuánto cambió el dinero total de sus cuentas.
  with q(cual, desde, hasta) as (values ('actual', ini, hasta), ('anterior', ini_ant, hasta_ant)),
  t as (
    select q.cual, q.desde, q.hasta, count(m.id) as n,
      coalesce(sum(m.monto) filter (where m.tipo = 'ingreso' and m.deuda_id is null), 0) as ganado,
      coalesce(sum(m.monto) filter (where m.tipo = 'egreso' and m.deuda_id is null), 0) as gastado,
      coalesce(sum(m.monto) filter (where m.tipo = 'egreso' and m.deuda_rol = 'abono'), 0) as deudas_pagadas,
      coalesce(sum(m.monto) filter (where m.tipo = 'egreso' and m.deuda_rol = 'origen'), 0) as prestado,
      coalesce(sum(m.monto) filter (where m.tipo = 'ingreso' and m.deuda_rol = 'abono'), 0) as cobrado,
      coalesce(sum(m.monto) filter (where m.tipo = 'ingreso' and m.deuda_rol = 'origen'), 0) as recibido_prestado,
      case when ahorro_id is not null then
        coalesce(sum(m.monto) filter (where m.tipo = 'transferencia' and m.cuenta_destino_id = ahorro_id), 0)
        - coalesce(sum(m.monto) filter (where m.tipo = 'transferencia' and m.cuenta_id = ahorro_id), 0) end as ahorrado,
      coalesce(sum(case m.tipo when 'ingreso' then m.monto when 'egreso' then -m.monto else 0 end), 0) as balance
    from q left join public.movimientos m on m.fecha between q.desde and q.hasta group by 1, 2, 3)
  select max(j::text) filter (where cual = 'actual')::json, max(j::text) filter (where cual = 'anterior')::json into actual, anterior
    from (select cual, json_build_object('inicio', desde, 'hasta', t.hasta, 'movimientos', n, 'ganado', ganado, 'gastado', gastado, 'ahorrado', ahorrado,
      'deudas_pagadas', deudas_pagadas, 'prestado', prestado, 'cobrado', cobrado, 'recibido_prestado', recibido_prestado, 'balance', balance) as j from t) x;

  -- Sin registros hasta esa fecha no hay con qué comparar: se devuelve null en vez de ceros que parecerían un dato.
  if primero is null or primero > hasta_ant then anterior := null; end if;

  select coalesce(json_agg(json_build_object('id', id, 'categoria', nombre, 'icono', icono, 'actual', act, 'anterior', case when anterior is not null then ant end) order by act desc, ant desc, nombre), '[]')
    into cats from (
      select c.id, coalesce(c.nombre, 'Sin Categoría') as nombre, c.icono,
        coalesce(sum(m.monto) filter (where m.fecha >= ini), 0) as act, coalesce(sum(m.monto) filter (where m.fecha < ini), 0) as ant
      from public.movimientos m left join public.categorias c on c.id = m.categoria_id
      where m.tipo = 'egreso' and m.deuda_id is null and (m.fecha between ini and hasta or m.fecha between ini_ant and hasta_ant)
      group by c.id, c.nombre, c.icono) x;

  return json_build_object(
    'atras', v_atras, 'en_curso', v_atras = 0,
    'inicio', ini, 'fin', fin, 'hasta', hasta,
    'cuenta_ahorro', (select nombre from public.cuentas where id = ahorro_id),
    'actual', actual, 'anterior', anterior,
    -- La comparación es parcial si empezó a registrar cuando la quincena anterior ya había comenzado.
    'anterior_parcial', anterior is not null and primero > ini_ant,
    'primer_registro', primero,
    'hay_mas', coalesce(primero < ini, false),
    'categorias', cats);
end $$;
revoke all on function public.inicio_quincena(date), public.cierre_quincena(integer) from public, anon;
grant execute on function public.inicio_quincena(date), public.cierre_quincena(integer) to authenticated, service_role;
