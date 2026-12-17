import { useMemo, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid, LineChart, Line } from 'recharts'
import { getHistorialMensual, getCatalogos } from '../lib/data'
import { useAsync } from '../lib/useAsync'
import { money, nombreMes, COLORES } from '../lib/format'

const compacto = (v) => (Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : Math.abs(v) >= 1e3 ? Math.round(v / 1e3) + 'k' : v)

// Análisis: agrega en el navegador los movimientos de los últimos N meses.
// (Con pocos miles de filas es más simple que crear otra función SQL.)
export default function Analisis() {
  const [meses, setMeses] = useState(6)
  const hist = useAsync(() => getHistorialMensual(meses), [meses])
  const cat = useAsync(getCatalogos)

  const { porMes, porCategoria, topCats } = useMemo(() => {
    const porMes = {}, porCatMes = {}, totCat = {}
    const nombres = Object.fromEntries((cat.data?.categorias || []).map((c) => [c.id, c.nombre]))
    for (const m of hist.data || []) {
      const ym = m.fecha.slice(0, 7)
      porMes[ym] ??= { ym, ingresos: 0, egresos: 0 }
      if (m.tipo === 'ingreso') porMes[ym].ingresos += Number(m.monto)
      if (m.tipo === 'egreso') {
        porMes[ym].egresos += Number(m.monto)
        const n = nombres[m.categoria_id] || 'Sin categoría'
        porCatMes[ym] ??= { ym }
        porCatMes[ym][n] = (porCatMes[ym][n] || 0) + Number(m.monto)
        totCat[n] = (totCat[n] || 0) + Number(m.monto)
      }
    }
    const orden = Object.keys(porMes).sort()
    const topCats = Object.entries(totCat).sort((a, b) => b[1] - a[1]).map(([n, v]) => ({ n, v }))
    return {
      porMes: orden.map((k) => ({ ...porMes[k], mes: nombreMes(k), ahorro: porMes[k].ingresos - porMes[k].egresos })),
      porCategoria: orden.map((k) => ({ mes: nombreMes(k), ...(porCatMes[k] || {}) })),
      topCats,
    }
  }, [hist.data, cat.data])

  if (hist.loading || cat.loading) return <p>Cargando…</p>
  if (hist.error) return <p className="error">{hist.error}</p>
  const totalEg = topCats.reduce((s, c) => s + c.v, 0)
  const promMes = porMes.length ? totalEg / porMes.length : 0
  const top6 = topCats.slice(0, 6).map((c) => c.n)

  return (
    <div className="stack">
      <header className="fila-entre">
        <h2>Análisis</h2>
        <select value={meses} onChange={(e) => setMeses(Number(e.target.value))}>
          <option value={3}>Últimos 3 meses</option><option value={6}>Últimos 6 meses</option><option value={12}>Últimos 12 meses</option>
        </select>
      </header>

      {porMes.length === 0 ? <p className="tenue">No hay movimientos en este periodo. Prueba un rango más largo.</p> : <>
      <div className="kpis">
        <div className="tarjeta kpi"><span className="tenue">Gasto promedio/mes</span><strong>{money(promMes)}</strong></div>
        <div className="tarjeta kpi"><span className="tenue">Categoría principal</span><strong>{topCats[0]?.n || '—'}</strong><small className="tenue">{topCats[0] ? `${Math.round((topCats[0].v / totalEg) * 100)}% del gasto` : ''}</small></div>
        <div className="tarjeta kpi"><span className="tenue">Meses con ahorro</span><strong>{porMes.filter((m) => m.ahorro > 0).length} / {porMes.length}</strong></div>
      </div>

      <section className="tarjeta">
        <h3>Ingresos vs egresos por mes</h3>
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={porMes}>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
            <XAxis dataKey="mes" stroke="#94a3b8" /><YAxis tickFormatter={compacto} stroke="#94a3b8" />
            <Tooltip formatter={(v) => money(v)} contentStyle={{ background: '#1e293b', border: 0 }} />
            <Legend />
            <Bar dataKey="ingresos" name="Ingresos" fill="#22c55e" radius={[4, 4, 0, 0]} />
            <Bar dataKey="egresos" name="Egresos" fill="#f43f5e" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </section>

      <section className="tarjeta">
        <h3>Gasto por categoría, mes a mes (top 6)</h3>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={porCategoria}>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
            <XAxis dataKey="mes" stroke="#94a3b8" /><YAxis tickFormatter={compacto} stroke="#94a3b8" />
            <Tooltip formatter={(v) => money(v)} contentStyle={{ background: '#1e293b', border: 0 }} />
            <Legend />
            {top6.map((n, i) => <Bar key={n} dataKey={n} stackId="a" fill={COLORES[i]} />)}
          </BarChart>
        </ResponsiveContainer>
      </section>

      <section className="tarjeta">
        <h3>Ahorro mensual</h3>
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={porMes}>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
            <XAxis dataKey="mes" stroke="#94a3b8" /><YAxis tickFormatter={compacto} stroke="#94a3b8" />
            <Tooltip formatter={(v) => money(v)} contentStyle={{ background: '#1e293b', border: 0 }} />
            <Line dataKey="ahorro" name="Ingresos − egresos" stroke="#38bdf8" strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      </section>

      <section className="tarjeta">
        <h3>Ranking de categorías</h3>
        {topCats.map((c, i) => (
          <div key={c.n} className="tope">
            <div className="fila-entre"><span>{c.n}</span><span>{money(c.v)} · {Math.round((c.v / totalEg) * 100)}%</span></div>
            <div className="barra"><div style={{ width: (c.v / topCats[0].v) * 100 + '%', background: COLORES[i % COLORES.length] }} /></div>
          </div>
        ))}
      </section>
      </>}
    </div>
  )
}
