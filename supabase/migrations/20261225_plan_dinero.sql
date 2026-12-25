-- Plan de dinero (ESX): cuánto pasar al ahorro, cuánto gastar en comidas y cuánto queda libre hasta el próximo pago.
-- Agrega cuatro preferencias a "ajustes" y una función de solo lectura; no toca movimientos, cuentas ni permisos existentes.
-- La app y Alexa llaman la misma función, así siempre dicen las mismas cifras.
-- Reversible con 20261225_plan_dinero_revertir.sql.
alter table public.ajustes
  add column if not exists cuenta_ahorro_id bigint references public.cuentas(id) on delete set null,
  add column if not exists categoria_comida_id bigint references public.categorias(id) on delete set null,
  add column if not exists ahorro_pct smallint not null default 50 check (ahorro_pct between 0 and 100),
  add column if not exists colchon numeric not null default 0 check (colchon >= 0);

-- Valores iniciales: la cuenta Nu (si hay una sola) y la categoría de comidas.
update public.ajustes set
  cuenta_ahorro_id = coalesce(cuenta_ahorro_id, (select min(id) from public.cuentas where banco = 'nu' and activa having count(*) = 1)),
  categoria_comida_id = coalesce(categoria_comida_id, (select min(id) from public.categorias where tipo = 'egreso' and activa and nombre ilike 'comida%'));

create or replace function public.plan_dinero() returns json
language plpgsql stable set search_path to '' as $$
declare
  hoy date := public.hoy_co();
  ini date := date_trunc('month', hoy)::date;
  fin date := (date_trunc('month', hoy) + interval '1 month - 1 day')::date;
  a record;
  pago date; inicio date; recibido boolean; dias int; parte numeric; parte_sig numeric := 0;
  v_disponible numeric; v_ahorrado numeric; v_ya numeric; v_fijos numeric; v_deudas numeric; v_deudas_otras numeric;
  v_comida numeric; v_otros numeric; v_gasta_comida numeric;
  sobrante numeric; excedente numeric; v_ahorro numeric;
  topes json; comida json;
begin
  select cuenta_ahorro_id, categoria_comida_id, coalesce(ahorro_pct, 50) as pct, coalesce(colchon, 0) as colchon
    into a from (select 1) uno left join public.ajustes on ajustes.id = 1;

  -- Próximo pago: el 15 o el último día del mes. El mismo día de pago ya se planea hasta el siguiente.
  pago := case when extract(day from hoy) < 15 then ini + 14 when hoy < fin then fin else fin + 15 end;
  -- Si la nómina llegó unos días antes (por ejemplo, el 30 en un mes de 31), también se planea hasta el siguiente.
  recibido := exists (select 1 from public.movimientos m join public.categorias c on c.id = m.categoria_id
    where m.tipo = 'ingreso' and m.deuda_id is null and lower(c.nombre) in ('nómina', 'nomina') and m.fecha between pago - 5 and hoy);
  if recibido then pago := case when pago = fin then fin + 15 else fin end; end if;

  -- Inicio de la quincena: el pago anterior, o el día en que llegó la nómina si fue antes.
  inicio := case when extract(day from pago) = 15 then pago - 15 else date_trunc('month', pago)::date + 14 end;
  inicio := least(inicio, (select min(m.fecha) from public.movimientos m join public.categorias c on c.id = m.categoria_id
    where m.tipo = 'ingreso' and m.deuda_id is null and lower(c.nombre) in ('nómina', 'nomina') and m.fecha between inicio - 5 and hoy));

  dias := pago - hoy + 1;
  -- Parte de los topes que corresponde a los días hasta el pago (este mes y, si aplica, el siguiente).
  parte := (least(pago, fin) - hoy + 1)::numeric / (fin - hoy + 1);
  if pago > fin then
    parte_sig := extract(day from pago)::numeric / extract(day from (fin + 1 + interval '1 month - 1 day'));
  end if;

  select coalesce(sum(saldo) filter (where id is distinct from a.cuenta_ahorro_id), 0), coalesce(sum(saldo) filter (where id = a.cuenta_ahorro_id), 0)
    into v_disponible, v_ahorrado from public.v_cuentas where activa;

  -- Lo que ya pasó al ahorro en esta quincena cuenta para la meta; así no se vuelve a pedir después de cada transferencia.
  select greatest(coalesce(sum(case when cuenta_destino_id = a.cuenta_ahorro_id then monto else -monto end), 0), 0) into v_ya
    from public.movimientos where tipo = 'transferencia' and fecha between inicio and hoy
      and (cuenta_destino_id = a.cuenta_ahorro_id or cuenta_id = a.cuenta_ahorro_id);

  -- Gastos fijos que vencen antes del pago: los pendientes de este mes y los del mes siguiente si ya tocan.
  select coalesce((select sum(monto) from public.recurrentes_pendientes() where tipo = 'egreso' and fecha_programada <= pago), 0)
       + coalesce((select sum(monto) from public.recurrentes where activo and tipo = 'egreso' and pago > fin and fin + dia_mes <= pago), 0)
    into v_fijos;

  select coalesce(sum(pendiente) filter (where fecha_limite <= pago), 0), coalesce(sum(pendiente) filter (where fecha_limite is null or fecha_limite > pago), 0)
    into v_deudas, v_deudas_otras from public.v_deudas where direccion = 'debo' and estado = 'activa';

  -- Por cada tope: lo que queda sin contar los pagos fijos de esa categoría, que ya se apartan arriba.
  with t as (
    select c.id, c.nombre, c.icono, c.tope_mensual as tope, coalesce(g.total, 0) as gastado,
      round(greatest(c.tope_mensual - coalesce(g.total, 0) - coalesce(p.monto, 0), 0) * parte
          + greatest(c.tope_mensual - coalesce(r.monto, 0), 0) * parte_sig) as reserva
    from public.categorias c
    left join public.gastos_categoria(ini, fin) g on g.categoria_id = c.id
    left join (select categoria_id, sum(monto) monto from public.recurrentes_pendientes() where tipo = 'egreso' group by 1) p on p.categoria_id = c.id
    left join (select categoria_id, sum(monto) monto from public.recurrentes where activo and tipo = 'egreso' group by 1) r on r.categoria_id = c.id
    where c.tipo = 'egreso' and c.activa and c.tope_mensual is not null)
  select coalesce(sum(reserva) filter (where id = a.categoria_comida_id), 0), coalesce(sum(reserva) filter (where id is distinct from a.categoria_comida_id), 0),
      coalesce(json_agg(json_build_object('id', id, 'categoria', nombre, 'reserva', reserva) order by nombre) filter (where id is distinct from a.categoria_comida_id and reserva > 0), '[]')
    into v_comida, v_otros, topes from t;

  -- Si no alcanza, primero van los pagos fijos y las deudas; la comida recibe lo que quede.
  v_gasta_comida := least(v_comida, greatest(v_disponible - v_fijos - v_deudas, 0));
  sobrante := v_disponible - v_fijos - v_deudas - v_comida - v_otros;
  excedente := greatest(sobrante - a.colchon, 0);
  v_ahorro := case when a.cuenta_ahorro_id is null then 0 else floor(greatest(least((excedente + v_ya) * a.pct / 100 - v_ya, excedente), 0) / 1000) * 1000 end;

  select json_build_object('id', c.id, 'categoria', c.nombre, 'tope', c.tope_mensual, 'gastado', coalesce(g.total, 0),
      'queda_mes', c.tope_mensual - coalesce(g.total, 0), 'para_gastar', v_gasta_comida, 'por_dia', floor(v_gasta_comida / dias))
    into comida from public.categorias c left join public.gastos_categoria(ini, fin) g on g.categoria_id = c.id
    where c.id = a.categoria_comida_id;

  return json_build_object(
    'hoy', hoy, 'proximo_pago', pago, 'dias', dias,
    'disponible', v_disponible,
    'cuenta_ahorro', (select json_build_object('id', id, 'nombre', nombre, 'banco', banco, 'color', color, 'saldo', v_ahorrado) from public.cuentas where id = a.cuenta_ahorro_id),
    'fijos', v_fijos, 'deudas', v_deudas, 'deudas_otras', v_deudas_otras,
    'comida', comida, 'reserva_comida', v_comida,
    'reserva_otros', v_otros, 'otros', topes,
    'colchon', least(a.colchon, greatest(sobrante, 0)),
    'ahorro_pct', a.pct,
    'ya_ahorrado', v_ya,
    'ahorro', v_ahorro,
    'libre', excedente - v_ahorro,
    'faltante', greatest(-sobrante, 0),
    -- De qué cuentas sacar el ahorro: primero bancos y billeteras con más saldo; el efectivo, al final.
    'desde', (select coalesce(json_agg(json_build_object('id', id, 'nombre', nombre, 'monto', monto) order by n), '[]') from (
        select id, nombre, n, least(saldo, v_ahorro - previo) as monto from (
          select id, nombre, saldo, row_number() over w as n, coalesce(sum(saldo) over (w rows between unbounded preceding and 1 preceding), 0) as previo
          from public.v_cuentas where activa and saldo > 0 and id is distinct from a.cuenta_ahorro_id
          window w as (order by tipo = 'efectivo', saldo desc, id)) x) y where monto > 0));
end $$;
revoke all on function public.plan_dinero() from public, anon;
grant execute on function public.plan_dinero() to authenticated, service_role;
