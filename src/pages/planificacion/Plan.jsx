import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, SlidersHorizontal } from 'lucide-react'
import { getCatalogos, getConfigPlan, getPlan, guardarConfigPlan } from '../../lib/data'
import { useAsync } from '../../lib/useAsync'
import Cargando from '../../lib/Cargando'
import Cifra from '../../lib/Cifra'
import { useGuardar, BotonGuardar } from '../../lib/guardar'
import { money, fechaLarga } from '../../lib/format'
import { BancoLogo } from '../../lib/bancos'
import InputMonto from '../../lib/InputMonto'

// Mi Plan: cuánto pasar al ahorro, cuánto gastar en comidas y cuánto queda libre hasta el próximo pago.
// Las cifras vienen de plan_dinero() en la base de datos; aquí solo se muestran. La transferencia la hace el usuario.
export default function Plan() {
  const plan = useAsync(getPlan, [], 'plan')
  const [ajustar, setAjustar] = useState(false)
  if (plan.loading) return <Cargando cifras={3} />
  if (plan.error) return <p className="error">{plan.error}</p>
  const p = plan.data
  const falta = Number(p.faltante) > 0

  return (
    <>
      <section className="tarjeta stack">
        <Libre p={p} />
        <div><button className="btn-sec" onClick={() => setAjustar(true)}><SlidersHorizontal size={16} aria-hidden="true" /> Ajustar plan</button></div>
      </section>

      {falta && <p className="aviso">Con el dinero de sus cuentas le faltan {money(p.faltante)} para cubrir lo planeado. Por ahora no es recomendable pasar dinero al ahorro.</p>}
      <Ahorro p={p} onElegir={() => setAjustar(true)} />
      <Comidas p={p} onElegir={() => setAjustar(true)} />
      <Cuentas p={p} />
      {ajustar && <FormPlan onClose={() => setAjustar(false)} onSaved={() => { setAjustar(false); plan.reload() }} />}
    </>
  )
}

// Días desde el pago anterior hasta el próximo, contando los dos: se paga el 15 y el último día del mes.
const diasQuincena = (pago) => {
  const [a, m, d] = pago.split('-').map(Number)
  return d <= 15 ? 16 : new Date(a, m, 0).getDate() - 14
}

// Cuánto puede usar hasta el próximo pago, con una marca por día: las encendidas son los días que faltan.
export function Libre({ p }) {
  const total = Math.max(diasQuincena(p.proximo_pago), p.dias)
  const partes = [
    [p.cuenta_ahorro ? `Pasar a ${p.cuenta_ahorro.nombre}` : 'Pasar al ahorro', p.cuenta_ahorro ? money(p.ahorro) : '—'],
    [p.comida?.categoria || 'Comidas', p.comida?.tope != null ? money(p.comida.para_gastar) : '—'],
  ]
  return (
    <div className="plan-libre">
      <div className="libre-cifra"><span className="tenue">Libre hasta el próximo pago</span><Cifra>{money(p.libre)}</Cifra></div>
      <div className="dias-pago" aria-hidden="true">{Array.from({ length: total }, (_, i) => <i key={i} className={i >= total - p.dias ? 'falta' : ''} />)}</div>
      <small className="tenue">{p.dias === 1 ? 'Queda 1 día' : `Quedan ${p.dias} días`}, contando hoy. Próximo pago: {fechaLarga(p.proximo_pago)}.</small>
      <div className="libre-partes">{partes.map(([titulo, valor]) => <div key={titulo}><span className="tenue">{titulo}</span><strong>{valor}</strong></div>)}</div>
    </div>
  )
}

function Ahorro({ p, onElegir }) {
  const c = p.cuenta_ahorro
  if (!c) return (
    <section className="tarjeta stack">
      <h3>Ahorro</h3>
      <p className="tenue">Elija la cuenta donde guarda sus ahorros para calcular cuánto puede pasar.</p>
      <div><button className="btn" onClick={onElegir}>Elegir cuenta de ahorro</button></div>
    </section>
  )
  const ya = Number(p.ya_ahorrado)
  const consejo = Number(p.ahorro) > 0
    ? `Puede pasar ${money(p.ahorro)}${ya > 0 ? ' más' : ''} a ${c.nombre} y le quedan ${money(p.libre)} libres para lo demás.`
    : Number(p.faltante) > 0 ? 'Primero cubra los pagos y las comidas de estos días.'
    : ya > 0 ? 'Ya cumplió el ahorro sugerido para esta quincena.'
    : 'Por ahora no hay un excedente para pasar al ahorro.'
  return (
    <section className="tarjeta stack">
      <div className="fila-entre">
        <div className="fila"><BancoLogo banco={c.banco} color={c.color} nombre={c.nombre} size={36} /><div><h3 className="sin-margen">Ahorro en {c.nombre}</h3><small className="tenue">Saldo actual: {money(c.saldo)}</small></div></div>
        {ya > 0 && <span className="chip">Ya pasó {money(ya)} esta quincena</span>}
      </div>
      <p>{consejo}</p>
      {p.desde.length > 0 && (
        <>
          <ul className="lista">
            {p.desde.map((d) => (
              <li key={d.id} className="origen-ahorro">
                <span className="icono-texto">{d.nombre} <ArrowRight size={16} aria-hidden="true" /> {c.nombre}</span><b>{money(d.monto)}</b>
                <Link className="btn-sec btn-mini" to={`/movimientos?nuevo=1&tipo=transferencia&monto=${Math.round(d.monto)}&cuenta_id=${d.id}&cuenta_destino_id=${c.id}`}>Registrar</Link>
              </li>
            ))}
          </ul>
          <small className="tenue">La aplicación no mueve dinero. Haga la transferencia en su banco y luego toque Registrar para actualizar sus saldos.</small>
        </>
      )}
    </section>
  )
}

function Comidas({ p, onElegir }) {
  const c = p.comida
  if (!c) return (
    <section className="tarjeta stack">
      <h3>Comidas</h3>
      <p className="tenue">Elija la categoría donde registra sus comidas para calcular cuánto puede gastar.</p>
      <div><button className="btn" onClick={onElegir}>Elegir categoría</button></div>
    </section>
  )
  if (c.tope == null) return (
    <section className="tarjeta stack">
      <h3>{c.categoria}</h3>
      <p className="tenue">Defina un presupuesto mensual para esta categoría y aquí verá cuánto puede gastar.</p>
      <div><Link className="btn" to="/planificacion?vista=presupuesto">Definir presupuesto</Link></div>
    </section>
  )
  const queda = Number(c.queda_mes)
  return (
    <section className="tarjeta stack">
      <h3>{c.categoria}</h3>
      {Number(c.para_gastar) > 0
        ? <p>Puede gastar {money(c.para_gastar)} hasta el {fechaLarga(p.proximo_pago)}, unos <b>{money(c.por_dia)} por día</b>.</p>
        : queda <= 0 ? <p>Ya usó todo el presupuesto de {c.categoria} de este mes.</p> : <p>Sus cuentas no alcanzan para el presupuesto de {c.categoria} después de los pagos pendientes.</p>}
      <small className="tenue">Este mes lleva {money(c.gastado)} de {money(c.tope)}. {queda >= 0 ? `Quedan ${money(queda)} del presupuesto.` : `Se pasó por ${money(-queda)}.`}</small>
    </section>
  )
}

// La cuenta completa, para que se vea de dónde sale cada cifra.
function Cuentas({ p }) {
  const filas = [
    ['Pagos fijos por vencer', p.fijos, '/planificacion?vista=fijos'],
    ['Deudas con fecha límite', p.deudas, '/deudas'],
    [p.comida?.categoria || 'Comidas', p.reserva_comida],
    ...p.otros.map((o) => [`Presupuesto de ${o.categoria}`, o.reserva, '/planificacion?vista=presupuesto']),
    ['Reserva mínima', p.colchon],
  ].filter(([, v]) => Number(v) > 0)
  return (
    <section className="tarjeta">
      <h3>De dónde salen las cifras</h3>
      <dl className="lista-pago">
        <div><dt>Dinero en cuentas{p.cuenta_ahorro ? ` (sin ${p.cuenta_ahorro.nombre})` : ''}</dt><dd>{money(p.disponible)}</dd></div>
        {filas.map(([nombre, valor, a]) => <div key={nombre}><dt>{a ? <Link to={a} className="link-fila">{nombre}</Link> : nombre}</dt><dd>−{money(valor)}</dd></div>)}
        {Number(p.faltante) > 0
          ? <div className="total"><dt>Faltante</dt><dd className="neg">{money(p.faltante)}</dd></div>
          : <>
            {p.cuenta_ahorro && Number(p.ahorro) > 0 && <div><dt>Ahorro sugerido</dt><dd>−{money(p.ahorro)}</dd></div>}
            <div className="total"><dt>Libre</dt><dd className="pos">{money(p.libre)}</dd></div>
          </>}
      </dl>
      <small className="tenue">
        El ahorro sugerido es el {p.ahorro_pct} % de lo que sobra. No se cuentan ingresos que aún no han llegado.
        {Number(p.deudas_otras) > 0 && ` Además tiene ${money(p.deudas_otras)} en deudas activas que no vencen en estos días y no están descontadas.`}
      </small>
    </section>
  )
}

function FormPlan({ onClose, onSaved }) {
  const datos = useAsync(async () => { const [config, cat] = await Promise.all([getConfigPlan(), getCatalogos()]); return { config, cat } })
  const [cambios, setCambios] = useState({})
  const { ocupado, error, guardar: enviar } = useGuardar()
  const c = { ...datos.data?.config, ...cambios }
  const set = (k) => (e) => setCambios({ ...cambios, [k]: e.target.value })
  const guardar = (e) => {
    e.preventDefault()
    enviar(async () => {
      await guardarConfigPlan({ cuenta_ahorro_id: c.cuenta_ahorro_id, categoria_comida_id: c.categoria_comida_id, ahorro_pct: Number(c.ahorro_pct), colchon: Number(c.colchon || 0) })
      onSaved()
    }, 'Plan guardado')
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>Ajustar plan</h3>
        {datos.error && <p className="error">{datos.error}</p>}
        {datos.loading ? <Cargando filas={3} /> : datos.data && <>
          <label>Ahorrar el {c.ahorro_pct} % de lo que sobra
            <input type="range" min="0" max="100" step="5" value={c.ahorro_pct} onChange={set('ahorro_pct')} />
          </label>
          <label>Cuenta de ahorro
            <select value={c.cuenta_ahorro_id ?? ''} onChange={set('cuenta_ahorro_id')}>
              <option value="">Sin cuenta de ahorro</option>
              {datos.data.cat.cuentas.filter((x) => x.activa).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select>
          </label>
          <label>Categoría de comidas
            <select value={c.categoria_comida_id ?? ''} onChange={set('categoria_comida_id')}>
              <option value="">Sin categoría</option>
              {datos.data.cat.categorias.filter((x) => x.activa && x.tipo === 'egreso').map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select>
          </label>
          <label>Reserva mínima (opcional)<InputMonto min={0} value={c.colchon} onChange={set('colchon')} />
            <small className="tenue">Dinero que siempre quiere dejar en sus cuentas para imprevistos.</small></label>
        </>}
        {error && <p className="error">{error}</p>}
        <div className="fila-fin"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><BotonGuardar ocupado={ocupado} disabled={!datos.data}>Guardar</BotonGuardar></div>
      </form>
    </div>
  )
}
