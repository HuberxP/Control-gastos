import { useMemo, useState } from 'react'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, BarChart, Bar, Cell, ReferenceLine } from 'recharts'
import { money, nombreMes, hoyCO } from '../../lib/format'
import { seriePatrimonio, proyeccionMes, gastoPorDia, gastoPorDiaSemana, gastosHormiga } from '../../lib/analitica'
import { cap } from '../../lib/etiquetas'
import { tooltip as estiloTooltip, EGRESOS, LINEA, GRILLA, EJE, COLORES } from '../../lib/colores'

const compacto = (v) => (Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : Math.abs(v) >= 1e3 ? Math.round(v / 1e3) + 'k' : v)
const tooltip = { ...estiloTooltip, formatter: (v) => money(v) }
// Mapa de calor: un solo tono, de apagado a intenso. Los dos más intensos llevan letra oscura.
const CALOR = [0, 30, 50, 75, 100].map((p) => `color-mix(in srgb, var(--neg) ${p}%, var(--hundido))`)

// ---------------- Patrimonio neto ----------------
export function Patrimonio({ d }) {
  const [meses, setMeses] = useState(6)
  const serie = useMemo(() => seriePatrimonio(d.movs, d.deudas, d.cuentas, meses).map((p) => ({ ...p, mes: nombreMes(p.ym) })), [d, meses])
  const actual = serie[serie.length - 1]
  const anterior = serie[serie.length - 2]
  const cambio = anterior ? actual.patrimonio - anterior.patrimonio : 0
  return (
    <>
      <section className="tarjeta destacado">
        <span className="tenue">Patrimonio Neto Actual</span>
        <strong className={'cifra-grande ' + (actual.patrimonio < 0 ? 'neg' : '')}>{money(actual.patrimonio)}</strong>
        {anterior && <small className={cambio >= 0 ? 'pos' : 'neg'}>{cambio >= 0 ? '▲' : '▼'} {money(Math.abs(cambio))} frente al mes anterior</small>}
        <div className="ecuacion">
          <div><small className="tenue">Dinero en Cuentas</small><b>{money(actual.liquidez)}</b></div>
          <span>+</span>
          <div><small className="tenue">Por Cobrar</small><b className="pos">{money(actual.meDeben)}</b></div>
          <span>−</span>
          <div><small className="tenue">Por Pagar</small><b className="neg">{money(actual.debo)}</b></div>
        </div>
        <small className="tenue">Incluye deudas activas y pausadas. Las saldadas no cuentan.</small>
      </section>
      <section className="tarjeta">
        <div className="fila-entre">
          <h3>Evolución del Patrimonio</h3>
          <select value={meses} onChange={(e) => setMeses(Number(e.target.value))} style={{ width: 'auto' }}>
            <option value={6}>Últimos 6 Meses</option><option value={12}>Últimos 12 Meses</option>
          </select>
        </div>
        <div className="grafico"><ResponsiveContainer width="99%" height={260}>
          <AreaChart data={serie}>
            <defs><linearGradient id="gPat" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={LINEA} stopOpacity={0.5} /><stop offset="100%" stopColor={LINEA} stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid vertical={false} stroke={GRILLA} />
            <XAxis dataKey="mes" stroke={EJE} /><YAxis tickFormatter={compacto} stroke={EJE} width={48} />
            <Tooltip {...tooltip} />
            <ReferenceLine y={0} stroke={EJE} />
            <Area isAnimationActive={false} dataKey="patrimonio" name="Patrimonio" stroke={LINEA} strokeWidth={2} fill="url(#gPat)" />
          </AreaChart>
        </ResponsiveContainer></div>
        <table className="tabla compacta">
          <thead><tr><th>Mes</th><th className="der">Cuentas</th><th className="der">Por Cobrar</th><th className="der">Por Pagar</th><th className="der">Patrimonio</th></tr></thead>
          <tbody>{[...serie].reverse().map((p) => (
            <tr key={p.ym}><td>{p.mes}</td><td className="der">{money(p.liquidez)}</td><td className="der pos">{money(p.meDeben)}</td><td className="der neg">{money(p.debo)}</td><td className="der"><b>{money(p.patrimonio)}</b></td></tr>
          ))}</tbody>
        </table>
      </section>
    </>
  )
}

// ---------------- Proyección de fin de mes ----------------
export function Proyeccion({ d }) {
  const p = useMemo(() => proyeccionMes(d.movs, d.cuentas, d.pendientes), [d])
  const avance = (p.dia / p.diasMes) * 100
  const balanceProy = p.ingresoProyectado - p.egresoProyectado
  return (
    <>
      <section className="tarjeta destacado">
        <span className="tenue">Saldo Estimado a Fin de Mes</span>
        <strong className={'cifra-grande ' + (p.saldoFinMes < 0 ? 'neg' : '')}>{money(p.saldoFinMes)}</strong>
        <small className="tenue">Hoy tiene {money(p.saldoActual)} · Quedan {p.restantes} días del mes</small>
        <div className="barra grande"><div style={{ width: avance + '%', background: 'var(--acento)' }} /></div>
        <small className="tenue">Día {p.dia} de {p.diasMes}</small>
      </section>
      <div className="kpis">
        <div className="tarjeta kpi"><span className="tenue">Ritmo de Gasto Diario</span><strong>{money(p.ritmo)}</strong><small className="tenue">Solo gastos variables</small></div>
        <div className="tarjeta kpi"><span className="tenue">Egresos Proyectados</span><strong className="neg">{money(p.egresoProyectado)}</strong><small className="tenue">Llevas {money(p.egresos)}</small></div>
        <div className="tarjeta kpi"><span className="tenue">Ingresos Proyectados</span><strong className="pos">{money(p.ingresoProyectado)}</strong><small className="tenue">Llevas {money(p.ingresos)}</small></div>
        <div className="tarjeta kpi"><span className="tenue">Balance Proyectado</span><strong className={balanceProy >= 0 ? 'pos' : 'neg'}>{money(balanceProy)}</strong></div>
      </div>
      <section className="tarjeta">
        <h3>¿Cómo se calcula?</h3>
        <ul className="lista">
          <li>Saldo actual en cuentas<b>{money(p.saldoActual)}</b></li>
          <li>− Gasto variable restante ({p.restantes} días × {money(p.ritmo)})<b className="neg">{money(p.ritmo * p.restantes)}</b></li>
          <li>− Pagos fijos pendientes<b className="neg">{money(p.fijosEg)}</b></li>
          <li>+ Ingresos fijos pendientes<b className="pos">{money(p.fijosIn)}</b></li>
          <li><b>= Saldo estimado a fin de mes</b><b>{money(p.saldoFinMes)}</b></li>
        </ul>
        {p.saldoFinMes < 0
          ? <p className="error">A este ritmo terminaría el mes en negativo. Para evitarlo, reduzca su gasto diario a máximo {money(Math.max(0, (p.saldoActual - p.fijosEg + p.fijosIn) / Math.max(1, p.restantes)))}.</p>
          : <p className="aviso-suave">Si mantiene este ritmo, cerrará el mes con saldo positivo.</p>}
      </section>
    </>
  )
}

// ---------------- Calendario de gastos ----------------
export function Calendario({ d, cat }) {
  const [mes, setMes] = useState(hoyCO().slice(0, 7))
  const [sel, setSel] = useState(null)
  const dias = useMemo(() => gastoPorDia(d.movs, mes), [d, mes])
  const [y, m] = mes.split('-').map(Number)
  const diasMes = new Date(y, m, 0).getDate()
  const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7
  const max = Math.max(1, ...Object.values(dias).map((x) => x.total))
  const total = Object.values(dias).reduce((s, x) => s + x.total, 0)
  const diasConGasto = Object.keys(dias).length
  const hoy = hoyCO()
  const semana = useMemo(() => {
    const desde = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10)
    return gastoPorDiaSemana(d.movs, desde)
  }, [d])
  const peorDia = semana.reduce((a, b) => (b.promedio > a.promedio ? b : a), semana[0])
  const movsDia = sel ? d.movs.filter((x) => x.fecha === `${mes}-${String(sel).padStart(2, '0')}` && x.tipo === 'egreso' && !x.deuda_id) : []
  const nombreCat = (id) => cat.categorias.find((c) => c.id === id)

  const nivel = (v) => (v ? Math.min(4, 1 + Math.floor((v / max) * 4)) : 0)

  return (
    <>
      <section className="tarjeta">
        <div className="fila-entre">
          <h3>Mapa de Calor de Gastos</h3>
          <input type="month" value={mes} onChange={(e) => { setMes(e.target.value); setSel(null) }} style={{ width: 'auto' }} />
        </div>
        <p className="tenue">Total: <b className="txt">{money(total)}</b> · Días con gastos: {diasConGasto} de {diasMes} · Días sin gastar: <b className="pos">{diasMes - diasConGasto}</b></p>
        <div className="calendario">
          {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((x, i) => <div key={i} className="cal-cab">{x}</div>)}
          {Array.from({ length: offset }).map((_, i) => <div key={'v' + i} />)}
          {Array.from({ length: diasMes }, (_, i) => i + 1).map((dia) => {
            const fecha = `${mes}-${String(dia).padStart(2, '0')}`
            const info = dias[dia]
            return (
              <button key={dia} className={'cal-dia' + (sel === dia ? ' activo' : '') + (fecha === hoy ? ' hoy' : '') + (fecha > hoy ? ' futuro' : '')}
                style={{ background: CALOR[nivel(info?.total)], color: nivel(info?.total) > 2 ? 'var(--sobre-color)' : undefined }} onClick={() => setSel(sel === dia ? null : dia)} title={info ? money(info.total) : 'Sin gastos'}>
                <span>{dia}</span>
                {info && <small>{compacto(info.total)}</small>}
              </button>
            )
          })}
        </div>
        <div className="leyenda-calor"><span>Menos</span>{CALOR.map((c) => <i key={c} style={{ background: c }} />)}<span>Más</span></div>
        {sel && (
          <div className="detalle-dia">
            <h4>{sel} de {new Date(y, m - 1, 15).toLocaleDateString('es-CO', { month: 'long' })}</h4>
            {movsDia.length === 0 ? <p className="tenue">No hubo gastos este día. 💪</p> : (
              <ul className="lista">{movsDia.map((x) => (
                <li key={x.id}>{nombreCat(x.categoria_id)?.icono || '💸'} {cap(x.descripcion || x.lugar) || nombreCat(x.categoria_id)?.nombre || 'Gasto'}<b className="neg">{money(x.monto)}</b></li>
              ))}</ul>
            )}
          </div>
        )}
      </section>
      <section className="tarjeta">
        <h3>Gasto Promedio por Día de la Semana</h3>
        <p className="tenue">Últimos 90 días. {peorDia?.promedio > 0 && <>El día que más gasta es el <b className="txt">{peorDia.nombre}</b>.</>}</p>
        <div className="grafico"><ResponsiveContainer width="99%" height={220}>
          <BarChart data={semana}>
            <CartesianGrid vertical={false} stroke={GRILLA} />
            <XAxis dataKey="dia" stroke={EJE} /><YAxis tickFormatter={compacto} stroke={EJE} width={44} />
            <Tooltip {...tooltip} />
            <Bar isAnimationActive={false} dataKey="promedio" name="Promedio" radius={[6, 6, 0, 0]}>
              {semana.map((s) => <Cell key={s.dia} fill={s === peorDia ? EGRESOS : COLORES[0]} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer></div>
      </section>
    </>
  )
}

// ---------------- Gastos hormiga ----------------
export function Hormiga({ d, cat }) {
  const [umbral, setUmbral] = useState(20000)
  const [dias, setDias] = useState(30)
  const catHormiga = cat.categorias.find((c) => c.nombre.toLowerCase() === 'hormiga')?.id
  const desde = new Date(Date.now() - dias * 864e5).toISOString().slice(0, 10)
  const h = useMemo(() => gastosHormiga(d.movs, desde, umbral, catHormiga), [d, desde, umbral, catHormiga])
  const maxG = h.grupos[0]?.total || 1
  return (
    <>
      <section className="tarjeta destacado hormiga">
        <span className="tenue">🐜 Gastos Hormiga · Últimos {dias} días</span>
        <strong className="cifra-grande">{money(h.total)}</strong>
        <small className="tenue">{h.n} compras pequeñas</small>
        <div className="ecuacion">
          <div><small className="tenue">Al Mes</small><b>{money(h.mensual)}</b></div>
          <div><small className="tenue">Al Año</small><b className="neg">{money(h.anual)}</b></div>
        </div>
        {h.anual > 0 && <p className="aviso-suave">Si reduce estos gastos a la mitad, ahorraría unos <b>{money(h.anual / 2)}</b> al año.</p>}
      </section>
      <section className="tarjeta">
        <div className="filtros abierto" style={{ display: 'grid', padding: 0 }}>
          <label>Considerar Hormiga si el Gasto es Menor o Igual a
            <select value={umbral} onChange={(e) => setUmbral(Number(e.target.value))}>
              {[5000, 10000, 15000, 20000, 30000, 50000].map((v) => <option key={v} value={v}>{money(v)}</option>)}
            </select>
          </label>
          <label>Periodo
            <select value={dias} onChange={(e) => setDias(Number(e.target.value))}>
              <option value={30}>Últimos 30 Días</option><option value={90}>Últimos 90 Días</option><option value={180}>Últimos 6 Meses</option>
            </select>
          </label>
        </div>
        <small className="tenue">También se incluyen todos los gastos de la categoría "Hormiga", sin importar el monto.</small>
      </section>
      <section className="tarjeta">
        <h3>¿Dónde se Va el Dinero?</h3>
        {h.grupos.length === 0 && <p className="tenue">No se detectaron gastos hormiga en este periodo. ¡Excelente! 🎉</p>}
        {h.grupos.slice(0, 15).map((g) => (
          <div key={g.nombre} className="tope">
            <div className="fila-entre"><span>{cap(g.nombre)} <span className="tenue">· {g.n} {g.n === 1 ? 'vez' : 'veces'}</span></span><span>{money(g.total)}</span></div>
            <div className="barra"><div style={{ width: (g.total / maxG) * 100 + '%', background: 'var(--naranja)' }} /></div>
          </div>
        ))}
      </section>
    </>
  )
}
