import { Link } from 'react-router-dom'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'
import { getResumen } from '../lib/data'
import { useAsync } from '../lib/useAsync'
import { money, COLORES, fechaLarga } from '../lib/format'
import { TIPO_CUENTA } from '../lib/etiquetas'
import { BancoLogo } from '../lib/bancos'

// Panel principal: usa la función SQL resumen() que ya existe en Supabase,
// así el cálculo pesado vive en la base de datos (una sola consulta).
export default function Resumen() {
  const { data: r, error, loading } = useAsync(getResumen)
  if (loading) return <p>Cargando…</p>
  if (error) return <p className="error">{error}</p>

  const cats = (r.mes.categorias || []).map((c) => ({ name: c.categoria === 'Sin categoría' ? 'Sin Categoría' : c.categoria, value: Number(c.total) }))
  const balance = r.mes.ingresos - r.mes.egresos

  return (
    <div className="stack">
      <header className="fila-entre">
        <h2>Resumen General · {fechaLarga(r.hoy)}</h2>
        <Link className="btn solo-escritorio" to="/movimientos?nuevo=1">+ Nuevo Movimiento</Link>
      </header>

      <div className="kpis">
        <Kpi titulo="Saldo Total" valor={money(r.saldo_total)} />
        <Kpi titulo="Disponible Tras Gastos Fijos" valor={money(r.saldo_libre)} nota={`Gastos fijos pendientes: ${money(r.fijos_pendientes)}`} />
        <Kpi titulo="Gasto Diario Promedio (30 Días)" valor={money(r.gasto_diario)} nota={r.dias_saldo != null ? `Cobertura estimada: ${r.dias_saldo} días` : ''} />
        <Kpi titulo="Balance del Mes" valor={money(balance)} clase={balance >= 0 ? 'pos' : 'neg'} nota={`+${money(r.mes.ingresos)} / −${money(r.mes.egresos)}`} />
      </div>

      <div className="grid-2">
        <section className="tarjeta">
          <h3>Gastos del Mes por Categoría</h3>
          {cats.length === 0 ? <p className="tenue">No hay gastos registrados este mes.</p> : (
            <div className="pie-wrap">
              <div className="grafico"><ResponsiveContainer width="99%" height={240}>
                <PieChart>
                  <Pie data={cats} dataKey="value" nameKey="name" innerRadius={55} outerRadius={95} paddingAngle={2}>
                    {cats.map((_, i) => <Cell key={i} fill={COLORES[i % COLORES.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => money(v)} />
                </PieChart>
              </ResponsiveContainer></div>
              <ul className="leyenda">
                {cats.map((c, i) => (
                  <li key={c.name}><span className="punto" style={{ background: COLORES[i % COLORES.length] }} />{c.name}<b>{money(c.value)}</b></li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="tarjeta">
          <h3>Cuentas</h3>
          <ul className="lista">
            {r.cuentas.map((c) => (
              <li key={c.id}><BancoLogo banco={c.banco} color={c.color} nombre={c.nombre} size={28} />{c.nombre}<span className="tenue"> · {TIPO_CUENTA[c.tipo] || c.tipo}</span><b>{money(c.saldo)}</b></li>
            ))}
          </ul>
          <h3>Deudas</h3>
          <ul className="lista">
            <li><Link to="/deudas" className="link-fila">Por Pagar (Activas)</Link><b className="neg">{money(r.deudas.debo)}</b></li>
            <li><Link to="/deudas" className="link-fila">Por Cobrar (Activas)</Link><b className="pos">{money(r.deudas.me_deben)}</b></li>
            <li>Deudas Pausadas<b>{r.deudas.pausadas}</b></li>
            {r.deudas.vencidas > 0 && <li className="neg">Vencidas<b>{r.deudas.vencidas}</b></li>}
          </ul>
        </section>
      </div>

      {r.topes.length > 0 && (
        <section className="tarjeta">
          <h3>Topes Mensuales</h3>
          {r.topes.map((t) => {
            const pct = Math.min(100, (t.gastado / t.tope) * 100)
            return (
              <div key={t.id} className="tope">
                <div className="fila-entre"><span>{t.categoria}</span><span>{money(t.gastado)} / {money(t.tope)}</span></div>
                <div className="barra"><div style={{ width: pct + '%', background: pct >= 100 ? '#f43f5e' : pct > 80 ? '#f59e0b' : '#22c55e' }} /></div>
              </div>
            )
          })}
        </section>
      )}

      {r.recurrentes.length > 0 && (
        <section className="tarjeta">
          <h3>Próximos Gastos Fijos</h3>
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

function Kpi({ titulo, valor, nota, clase = '' }) {
  return (
    <div className="tarjeta kpi">
      <span className="tenue">{titulo}</span>
      <strong className={clase}>{valor}</strong>
      {nota && <small className="tenue">{nota}</small>}
    </div>
  )
}
