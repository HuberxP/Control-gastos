import { useState } from 'react'
import { getCatalogos, getHistorialMensual, guardarCategoria } from '../../lib/data'
import { useAsync } from '../../lib/useAsync'
import Cargando from '../../lib/Cargando'
import { useGuardar, BotonGuardar } from '../../lib/guardar'
import { colorAvance } from '../../lib/colores'
import { money, hoyCO, nombreMes } from '../../lib/format'
import InputMonto from '../../lib/InputMonto'

const suma = (xs, f) => xs.reduce((s, x) => s + f(x), 0)

// Presupuesto: tope mensual por categoría de gasto, cuánto lleva y cuánto queda.
export default function Presupuesto() {
  const datos = useAsync(async () => { const [cat, movs] = await Promise.all([getCatalogos(), getHistorialMensual(2)]); return { cat, movs } }, [], 'presupuesto')
  const [editando, setEditando] = useState(null)
  if (datos.loading) return <Cargando cifras={3} />
  if (datos.error) return <p className="error">{datos.error}</p>

  const hoy = hoyCO()
  const mes = hoy.slice(0, 7)
  const [a, m, d] = hoy.split('-').map(Number)
  const dias = new Date(a, m, 0).getDate() - d + 1
  const gastos = datos.data.movs.filter((x) => x.tipo === 'egreso')
  const total = (id, actual) => suma(gastos.filter((x) => x.categoria_id === id && (x.fecha.slice(0, 7) === mes) === actual), (x) => Number(x.monto))
  const filas = datos.data.cat.categorias.filter((c) => c.tipo === 'egreso' && c.activa)
    .map((c) => ({ ...c, tope: c.tope_mensual == null ? null : Number(c.tope_mensual), gastado: total(c.id, true), anterior: total(c.id, false) }))
  const con = filas.filter((c) => c.tope != null).sort((x, y) => y.gastado / y.tope - x.gastado / x.tope)
  const sin = filas.filter((c) => c.tope == null).sort((x, y) => y.gastado - x.gastado)
  const tope = suma(con, (c) => c.tope), gastado = suma(con, (c) => c.gastado)
  const fuera = suma(gastos.filter((x) => x.fecha.slice(0, 7) === mes), (x) => Number(x.monto)) - gastado

  return (
    <>
      <div className="kpis kpis-3">
        <div className="tarjeta kpi"><span className="tenue">Presupuesto</span><strong>{money(tope)}</strong></div>
        <div className="tarjeta kpi"><span className="tenue">Gastado</span><strong>{money(gastado)}</strong></div>
        <div className="tarjeta kpi"><span className="tenue">{tope >= gastado ? 'Queda' : 'Se pasó por'}</span><strong className={tope >= gastado ? 'pos' : 'neg'}>{money(Math.abs(tope - gastado))}</strong></div>
      </div>

      <section className="tarjeta">
        <h3>Presupuesto de {nombreMes(mes)}</h3>
        {con.length === 0 && <p className="tenue">Aún no tiene presupuestos. Elija una categoría de abajo y defina cuánto quiere gastar al mes.</p>}
        {con.map((c) => {
          const pct = (c.gastado / c.tope) * 100
          const queda = c.tope - c.gastado
          return (
            <button key={c.id} className="fila-presupuesto" onClick={() => setEditando(c)} aria-label={`Editar presupuesto de ${c.nombre}`}>
              <span className="fila-entre"><b>{c.icono} {c.nombre}</b><b className={queda < 0 ? 'neg' : ''}>{queda >= 0 ? `Quedan ${money(queda)}` : `Se pasó por ${money(-queda)}`}</b></span>
              <span className="barra"><i style={{ width: Math.min(100, pct) + '%', background: colorAvance(pct) }} /></span>
              <span className="fila-entre tenue"><small>{money(c.gastado)} de {money(c.tope)} · {Math.round(pct)} %</small>{queda > 0 && <small>{money(Math.floor(queda / dias))} por día</small>}</span>
            </button>
          )
        })}
        {fuera > 0 && <small className="tenue">Este mes también gastó {money(fuera)} en categorías sin presupuesto.</small>}
      </section>

      {sin.length > 0 && (
        <section className="tarjeta clara">
          <h3>Categorías sin presupuesto</h3>
          <ul className="lista">
            {sin.map((c) => (
              <li key={c.id}><span>{c.icono} {c.nombre}{c.gastado > 0 && <><br /><small className="tenue">Este mes: {money(c.gastado)}</small></>}</span>
                <button className="btn-sec btn-mini al-final" onClick={() => setEditando(c)} aria-label={`Definir presupuesto de ${c.nombre}`}>Definir</button></li>
            ))}
          </ul>
        </section>
      )}
      {editando && <FormTope categoria={editando} onClose={() => setEditando(null)} onSaved={() => { setEditando(null); datos.reload() }} />}
    </>
  )
}

function FormTope({ categoria: c, onClose, onSaved }) {
  const [tope, setTope] = useState(c.tope ?? '')
  const { ocupado, error, guardar: enviar } = useGuardar()
  const guardar = (valor) => enviar(async () => { await guardarCategoria({ id: c.id, tope_mensual: valor }); onSaved() }, valor == null ? 'Presupuesto quitado' : 'Presupuesto guardado')
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); guardar(Number(tope)) }}>
        <h3>{c.icono} Presupuesto de {c.nombre}</h3>
        <label>Máximo al mes (COP)<InputMonto className="input-monto" min={1} value={tope} onChange={(e) => setTope(e.target.value)} required autoFocus /></label>
        <small className="tenue">Este mes lleva {money(c.gastado)}.{c.anterior > 0 && ` El mes pasado gastó ${money(c.anterior)}.`} Recibirá un aviso al registrar un gasto que lo supere.</small>
        {error && <p className="error">{error}</p>}
        <div className="fila-entre">
          {c.tope != null ? <button type="button" className="btn-peligro" disabled={ocupado} onClick={() => guardar(null)}>Quitar</button> : <span />}
          <div className="fila"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><BotonGuardar ocupado={ocupado}>Guardar</BotonGuardar></div>
        </div>
      </form>
    </div>
  )
}
