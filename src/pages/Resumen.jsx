import { Link } from 'react-router-dom'
import { getPlan, getResumen } from '../lib/data'
import { useAsync } from '../lib/useAsync'
import Cargando from '../lib/Cargando'
import Cifra from '../lib/Cifra'
import { colorAvance, NEUTRO } from '../lib/colores'
import { money, fechaLarga } from '../lib/format'
import { TIPO_CUENTA } from '../lib/etiquetas'
import { BancoLogo } from '../lib/bancos'
import { Libre } from './planificacion/Plan'
import { Plus } from 'lucide-react'

// Panel principal: usa la función SQL resumen() que ya existe en Supabase,
// así el cálculo pesado vive en la base de datos (una sola consulta).
export default function Resumen() {
  const { data: r, error, loading } = useAsync(getResumen, [], 'resumen')
  if (loading) return <Cargando cifras={4} />
  if (error) return <p className="error">{error}</p>

  const cats = (r.mes.categorias || []).map((c) => ({ name: c.categoria, value: Number(c.total) })).sort((a, b) => b.value - a.value)
  const balance = r.mes.ingresos - r.mes.egresos

  return (
    <div className="stack">
      <header className="fila-entre">
        <h2>Resumen general · {fechaLarga(r.hoy)}</h2>
        <Link className="btn solo-escritorio" to="/movimientos?nuevo=1"><Plus size={18} aria-hidden="true" /> Nuevo movimiento</Link>
      </header>

      <TarjetaPlan />

      <div className="kpis">
        <Kpi a="/ajustes?seccion=cuentas" ayuda="Ver el saldo de cada cuenta" titulo="Saldo total" valor={money(r.saldo_total)} nota="Ver detalle por cuenta" />
        <Kpi a="/planificacion?vista=fijos" ayuda="Ver los pagos fijos" titulo="Disponible tras gastos fijos" valor={money(r.saldo_libre)} nota={`Gastos fijos pendientes: ${money(r.fijos_pendientes)}`} />
        <Kpi a="/analisis?vista=calendario" ayuda="Ver el calendario de gasto" titulo="Gasto diario promedio (30 días)" valor={money(r.gasto_diario)} nota={r.dias_saldo != null ? `Cobertura estimada: ${r.dias_saldo} días` : ''} />
        <Kpi a="/movimientos" ayuda="Ver los movimientos del mes" titulo="Balance del mes" valor={money(balance)} clase={balance >= 0 ? 'pos' : 'neg'} nota={`Entró ${money(r.mes.ingresos)}, salió ${money(r.mes.egresos)}`} />
      </div>

      <div className="grid-2">
        <section className="tarjeta">
          <h3>Gastos del mes por categoría</h3>
          {cats.length === 0 ? <p className="tenue">No hay gastos registrados este mes.</p> : (
            cats.map((c, i) => (
              <div key={c.name} className="tope">
                <div className="fila-entre"><span>{c.name}</span><b>{money(c.value)}</b></div>
                <div className="barra"><div style={{ width: (c.value / cats[0].value) * 100 + '%', background: i === 0 ? 'var(--acento)' : NEUTRO }} /></div>
              </div>
            ))
          )}
        </section>

        <section className="tarjeta clara">
          <h3>Cuentas</h3>
          <ul className="lista">
            {r.cuentas.map((c) => (
              <li key={c.id}><BancoLogo banco={c.banco} color={c.color} nombre={c.nombre} size={28} />{c.nombre}<span className="tenue"> · {TIPO_CUENTA[c.tipo] || c.tipo}</span><b>{money(c.saldo)}</b></li>
            ))}
          </ul>
          <h3>Deudas</h3>
          <ul className="lista">
            <li><Link to="/deudas" className="link-fila">Por pagar (activas)</Link><b className="neg">{money(r.deudas.debo)}</b></li>
            <li><Link to="/deudas" className="link-fila">Por cobrar (activas)</Link><b className="pos">{money(r.deudas.me_deben)}</b></li>
            <li>Deudas pausadas<b>{r.deudas.pausadas}</b></li>
            {r.deudas.vencidas > 0 && <li className="neg">Vencidas<b>{r.deudas.vencidas}</b></li>}
          </ul>
        </section>
      </div>

      {r.topes.length > 0 && (
        <section className="tarjeta">
          <div className="fila-entre"><h3>Presupuesto del mes</h3><Link to="/planificacion?vista=presupuesto" className="btn-link">Ver todo</Link></div>
          {r.topes.map((t) => {
            const pct = Math.min(100, (t.gastado / t.tope) * 100)
            return (
              <div key={t.id} className="tope">
                <div className="fila-entre"><span>{t.categoria}</span><span>{money(t.gastado)} / {money(t.tope)}</span></div>
                <div className="barra"><div style={{ width: pct + '%', background: colorAvance(pct) }} /></div>
              </div>
            )
          })}
        </section>
      )}

      {r.recurrentes.length > 0 && (
        <section className="tarjeta clara">
          <h3>Próximos gastos fijos</h3>
          <ul className="lista">
            {r.recurrentes.map((x) => (
              <li key={x.id}>{x.nombre}<span className="tenue"> · {x.dias_faltan <= 0 ? 'Vence hoy o vencido' : `En ${x.dias_faltan} días`}</span><b>{money(x.monto)}</b></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

// La cifra principal de la app. Si el plan no se puede calcular, el resumen sigue funcionando sin esta tarjeta.
function TarjetaPlan() {
  const { data: p, loading } = useAsync(getPlan, [], 'plan')
  if (loading) return <section className="tarjeta"><Cargando filas={2} /></section>
  if (!p) return null
  return (
    <Link to="/planificacion?vista=plan" className="kpi" title="Ver Mi plan">
      <Libre p={p} />
      {Number(p.faltante) > 0 && <small className="neg">Le faltan {money(p.faltante)} para cubrir lo planeado.</small>}
      <span className="kpi-ir" aria-hidden="true">›</span>
    </Link>
  )
}

// Tarjeta de métrica. Con `a`, es un botón que lleva al detalle de esa cifra.
function Kpi({ titulo, valor, nota, clase = '', a, ayuda }) {
  const contenido = (
    <>
      <span className="tenue">{titulo}</span>
      <Cifra className={clase}>{valor}</Cifra>
      {nota && <small className="tenue">{nota}</small>}
      {a && <span className="kpi-ir" aria-hidden="true">›</span>}
    </>
  )
  return a
    ? <Link to={a} className="kpi" title={ayuda} aria-label={`${titulo}: ${valor}. ${ayuda}`}>{contenido}</Link>
    : <div className="tarjeta kpi">{contenido}</div>
}
