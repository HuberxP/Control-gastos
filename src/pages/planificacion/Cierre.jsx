import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, PiggyBank, ShoppingCart, TrendingUp } from 'lucide-react'
import { getCierre } from '../../lib/data'
import { useAsync } from '../../lib/useAsync'
import { money, fechaLarga } from '../../lib/format'

const diaMes = (d) => new Date(d + 'T12:00:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })
const rango = (a, b) => (a === b ? diaMes(a) : `${diaMes(a)} al ${diaMes(b)}`)
const signo = (n) => (n > 0 ? '+' : '') + money(n)

// Cierre de Quincena: cuánto ganó, gastó y ahorró frente a la anterior.
// Las cifras vienen de cierre_quincena() en la base de datos; aquí solo se muestran.
export default function Cierre() {
  const [atras, setAtras] = useState(null) // null: la base elige la última cerrada o, si no hay, la que está en curso
  const cierre = useAsync(() => getCierre(atras), [atras])
  if (cierre.loading) return <p>Cargando…</p>
  if (cierre.error) return <p className="error">{cierre.error}</p>
  const c = cierre.data
  const { actual, anterior } = c

  return (
    <>
      <section className="tarjeta destacado stack">
        <div className="cierre-nav">
          <button className="btn-sec" onClick={() => setAtras(c.atras + 1)} disabled={!c.hay_mas} aria-label="Quincena Anterior"><ChevronLeft size={18} aria-hidden="true" /></button>
          <div>
            <h3 className="sin-margen">{c.en_curso ? 'Quincena en Curso' : 'Quincena Cerrada'}</h3>
            <small className="tenue">{rango(c.inicio, c.fin)} de {c.fin.slice(0, 4)}</small>
          </div>
          <button className="btn-sec" onClick={() => setAtras(c.atras - 1)} disabled={c.en_curso} aria-label="Quincena Siguiente"><ChevronRight size={18} aria-hidden="true" /></button>
        </div>
        <Cifras c={c} />
        {c.en_curso && <small className="tenue">Cifras hasta hoy.{anterior && ` Se comparan con los mismos días de la quincena anterior (${rango(anterior.inicio, anterior.hasta)}).`}</small>}
      </section>

      {!anterior && <p className="aviso-suave">Aún no hay una quincena anterior con movimientos para comparar.</p>}
      {c.anterior_parcial && <p className="aviso">Empezó a registrar el {fechaLarga(c.primer_registro)}, con la quincena anterior ya iniciada. Por eso la comparación es parcial.</p>}

      <Detalle c={c} />
      <Categorias c={c} />
    </>
  )
}

function Cifras({ c }) {
  const cifras = [
    ['verde', TrendingUp, 'Ganó', 'ganado', true],
    ['naranja-tono', ShoppingCart, 'Gastó', 'gastado', false],
    ['azul', PiggyBank, 'Ahorró', 'ahorrado', true],
  ]
  return (
    <div className="cifras-plan">
      {cifras.map(([tono, Icono, titulo, campo, masEsMejor]) => {
        const valor = c.actual[campo]
        return (
          <div key={campo} className={tono}>
            <span className="accion-icono"><Icono size={20} aria-hidden="true" /></span>
            <span className="tenue">{titulo}</span>
            <strong>{valor == null ? '—' : money(valor)}</strong>
            {valor != null && c.anterior && <Cambio dif={valor - c.anterior[campo]} masEsMejor={masEsMejor} />}
          </div>
        )
      })}
    </div>
  )
}

function Cambio({ dif, masEsMejor }) {
  if (dif === 0) return <small className="tenue">Igual</small>
  return <small className={dif > 0 === masEsMejor ? 'pos' : 'neg'}>{money(Math.abs(dif))} {dif > 0 ? 'más' : 'menos'}</small>
}

// Las dos quincenas lado a lado. Los préstamos y las deudas solo aparecen si hubo.
function Detalle({ c }) {
  const { actual: a, anterior: b } = c
  const filas = [
    ['Ganó', 'ganado', 1], ['Gastó', 'gastado', -1], ['Pagó de Deudas', 'deudas_pagadas', -1], ['Prestó', 'prestado', -1],
    ['Le Pagaron Préstamos', 'cobrado', 1], ['Recibió Prestado', 'recibido_prestado', 1],
  ].filter(([, k], i) => i < 2 || a[k] > 0 || b?.[k] > 0)
  const valor = (q, k, s) => (q[k] > 0 && s < 0 ? '−' : '') + money(q[k])
  return (
    <section className="tarjeta stack">
      <h3>{b ? 'Comparación' : 'Detalle'}</h3>
      <table className="tabla-cierre">
        <thead><tr><th><span className="solo-lector">Concepto</span></th><th>{b ? 'Esta' : 'Valor'}</th>{b && <th>Anterior</th>}</tr></thead>
        <tbody>
          {filas.map(([nombre, k, s]) => <tr key={k}><th scope="row">{nombre}</th><td>{valor(a, k, s)}</td>{b && <td className="tenue">{valor(b, k, s)}</td>}</tr>)}
          <tr className="total"><th scope="row">Balance</th><td className={a.balance < 0 ? 'neg' : 'pos'}>{money(a.balance)}</td>{b && <td>{money(b.balance)}</td>}</tr>
          {c.cuenta_ahorro && <tr><th scope="row">Pasó a {c.cuenta_ahorro}</th><td>{money(a.ahorrado)}</td>{b && <td className="tenue">{money(b.ahorrado)}</td>}</tr>}
        </tbody>
      </table>
      <small className="tenue">
        {c.cuenta_ahorro
          ? `El balance es cuánto cambió el dinero de todas sus cuentas. Ahorró es lo que transfirió a ${c.cuenta_ahorro}, menos lo que sacó de allí.`
          : <>El balance es cuánto cambió el dinero de todas sus cuentas. Para ver cuánto ahorró, elija su cuenta de ahorro en <Link to="/planificacion?vista=plan" className="enlace">Mi Plan</Link>.</>}
      </small>
    </section>
  )
}

function Categorias({ c }) {
  const max = Math.max(...c.categorias.map((x) => Math.max(x.actual, x.anterior || 0)), 1)
  return (
    <section className="tarjeta stack">
      <h3>En Qué Gastó</h3>
      {c.categorias.length === 0 && <p className="tenue">No hay gastos registrados en esta quincena.</p>}
      {c.categorias.map((x) => {
        const dif = x.actual - (x.anterior || 0)
        return (
          <div key={x.id ?? 'sin'} className="cierre-cat">
            <div className="fila-entre"><span>{x.icono} {x.categoria}</span><b>{money(x.actual)}</b></div>
            <div className="barra"><div style={{ width: (x.actual / max) * 100 + '%', background: '#fb923c' }} /></div>
            {c.anterior && <div className="barra"><div style={{ width: (x.anterior / max) * 100 + '%', background: '#6b7480' }} /></div>}
            {c.anterior && <div className="fila-entre"><small className="tenue">Anterior: {money(x.anterior)}</small><small className={dif > 0 ? 'neg' : dif < 0 ? 'pos' : 'tenue'}>{dif === 0 ? 'Igual' : signo(dif)}</small></div>}
          </div>
        )
      })}
    </section>
  )
}
