import { useMemo, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid, LineChart, Line } from 'recharts'
import { getHistorialMensual, getCatalogos, getDatosAnalisis } from '../lib/data'
import { Patrimonio, Proyeccion, Calendario, Hormiga } from './analisis/Avanzado'
import { useAsync } from '../lib/useAsync'
import Cargando from '../lib/Cargando'
import { colorSerie, tooltip, INGRESOS, EGRESOS, LINEA, GRILLA, EJE, TARJETA } from '../lib/colores'
import { money, nombreMes } from '../lib/format'
import { Bug, CalendarDays, ChartColumn, Landmark, TrendingUp } from 'lucide-react'

const compacto = (v) => (Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : Math.abs(v) >= 1e3 ? Math.round(v / 1e3) + 'k' : v)

// Análisis: agrega en el navegador los movimientos de los últimos N meses.
// (Con pocos miles de filas es más simple que crear otra función SQL.)
function General() {
  const [meses, setMeses] = useState(6)
  const hist = useAsync(() => getHistorialMensual(meses), [meses], 'historial')
  const cat = useAsync(getCatalogos, [], 'catalogos')

  const { porMes, porCategoria, topCats } = useMemo(() => {
    const porMes = {}, porCatMes = {}, totCat = {}
    const nombres = Object.fromEntries((cat.data?.categorias || []).map((c) => [c.id, c.nombre]))
    for (const m of hist.data || []) {
      const ym = m.fecha.slice(0, 7)
      porMes[ym] ??= { ym, ingresos: 0, egresos: 0 }
      if (m.tipo === 'ingreso') porMes[ym].ingresos += Number(m.monto)
      if (m.tipo === 'egreso') {
        porMes[ym].egresos += Number(m.monto)
        const n = nombres[m.categoria_id] || 'Sin Categoría'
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

  if (hist.loading || cat.loading) return <Cargando cifras={3} />
  if (hist.error) return <p className="error">{hist.error}</p>
  const totalEg = topCats.reduce((s, c) => s + c.v, 0)
  const promMes = porMes.length ? totalEg / porMes.length : 0
  const top6 = topCats.slice(0, 6).map((c) => c.n)

  return (
    <div className="stack">
      <header className="fila-entre">
        <h3>Ingresos, Egresos y Categorías</h3>
        <select value={meses} onChange={(e) => setMeses(Number(e.target.value))}>
          <option value={3}>Últimos 3 Meses</option><option value={6}>Últimos 6 Meses</option><option value={12}>Últimos 12 Meses</option>
        </select>
      </header>

      {porMes.length === 0 ? <p className="tenue">No hay movimientos en este periodo. Seleccione un rango más amplio.</p> : <>
      <div className="kpis">
        <div className="tarjeta kpi"><span className="tenue">Gasto Promedio Mensual</span><strong>{money(promMes)}</strong></div>
        <div className="tarjeta kpi"><span className="tenue">Categoría Principal</span><strong>{topCats[0]?.n || '—'}</strong><small className="tenue">{topCats[0] ? `${Math.round((topCats[0].v / totalEg) * 100)}% del gasto` : ''}</small></div>
        <div className="tarjeta kpi"><span className="tenue">Meses con Ahorro</span><strong>{porMes.filter((m) => m.ahorro > 0).length} / {porMes.length}</strong></div>
      </div>

      <section className="tarjeta">
        <h3>Ingresos vs. Egresos por Mes</h3>
        <div className="grafico"><ResponsiveContainer width="99%" height={280}>
          <BarChart data={porMes}>
            <CartesianGrid vertical={false} stroke={GRILLA} />
            <XAxis dataKey="mes" stroke={EJE} /><YAxis tickFormatter={compacto} stroke={EJE} />
            <Tooltip {...tooltip} formatter={(v) => money(v)} />
            <Legend />
            <Bar dataKey="ingresos" name="Ingresos" fill={INGRESOS} animationBegin={0} animationDuration={350} radius={[4, 4, 0, 0]} />
            <Bar dataKey="egresos" name="Egresos" fill={EGRESOS} animationBegin={0} animationDuration={350} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer></div>
      </section>

      <section className="tarjeta">
        <h3>Gasto Mensual por Categoría (Top 6)</h3>
        <div className="grafico"><ResponsiveContainer width="99%" height={300}>
          <BarChart data={porCategoria}>
            <CartesianGrid vertical={false} stroke={GRILLA} />
            <XAxis dataKey="mes" stroke={EJE} /><YAxis tickFormatter={compacto} stroke={EJE} />
            <Tooltip {...tooltip} formatter={(v) => money(v)} />
            <Legend />
            {top6.map((n, i) => <Bar key={n} dataKey={n} stackId="a" fill={colorSerie(i)} stroke={TARJETA} strokeWidth={1} animationBegin={0} animationDuration={350} />)}
          </BarChart>
        </ResponsiveContainer></div>
      </section>

      <section className="tarjeta">
        <h3>Ahorro Mensual</h3>
        <div className="grafico"><ResponsiveContainer width="99%" height={220}>
          <LineChart data={porMes}>
            <CartesianGrid vertical={false} stroke={GRILLA} />
            <XAxis dataKey="mes" stroke={EJE} /><YAxis tickFormatter={compacto} stroke={EJE} />
            <Tooltip {...tooltip} formatter={(v) => money(v)} />
            <Line dataKey="ahorro" name="Ingresos − Egresos" stroke={LINEA} strokeWidth={2} animationBegin={0} animationDuration={350} />
          </LineChart>
        </ResponsiveContainer></div>
      </section>

      <section className="tarjeta">
        <h3>Ranking de Categorías</h3>
        {topCats.map((c, i) => (
          <div key={c.n} className="tope">
            <div className="fila-entre"><span>{c.n}</span><span>{money(c.v)} · {Math.round((c.v / totalEg) * 100)}%</span></div>
            <div className="barra"><div style={{ width: (c.v / topCats[0].v) * 100 + '%', background: colorSerie(i) }} /></div>
          </div>
        ))}
      </section>
      </>}
    </div>
  )
}

const PESTANAS = [
  ['general', ChartColumn, 'General'],
  ['patrimonio', Landmark, 'Patrimonio'],
  ['proyeccion', TrendingUp, 'Proyección'],
  ['calendario', CalendarDays, 'Calendario'],
  ['hormiga', Bug, 'Hormiga'],
]

export default function Analisis() {
  const [pestana, setPestana] = useState(() => new URLSearchParams(location.search).get('vista') || 'general')
  const datos = useAsync(getDatosAnalisis, [], 'analisis')
  const cat = useAsync(getCatalogos, [], 'catalogos')
  const listo = !datos.loading && !cat.loading
  return (
    <div className="stack">
      <h2>Análisis Financiero</h2>
      <div className="pestanas pestanas-ajustes">
        {PESTANAS.map(([id, Icono, nombre]) => (
          <button key={id} className={pestana === id ? 'activo' : ''} onClick={() => setPestana(id)}><Icono size={18} aria-hidden="true" />{nombre}</button>
        ))}
      </div>
      {datos.error && <p className="error">{datos.error}</p>}
      {pestana === 'general' && <General />}
      {pestana !== 'general' && !listo && <Cargando />}
      {listo && datos.data && pestana === 'patrimonio' && <Patrimonio d={datos.data} />}
      {listo && datos.data && pestana === 'proyeccion' && <Proyeccion d={datos.data} />}
      {listo && datos.data && pestana === 'calendario' && <Calendario d={datos.data} cat={cat.data} />}
      {listo && datos.data && pestana === 'hormiga' && <Hormiga d={datos.data} cat={cat.data} />}
    </div>
  )
}
