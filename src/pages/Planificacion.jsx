import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getMetas, guardarMeta, borrarMeta, getRecurrentes, getRecurrentesPendientes, guardarRecurrente, borrarRecurrente, registrarRecurrente, getCatalogos } from '../lib/data'
import { useAsync } from '../lib/useAsync'
import Cargando from '../lib/Cargando'
import { useGuardar, BotonGuardar } from '../lib/guardar'
import { money, fechaLarga, hoyCO } from '../lib/format'
import { BancoLogo } from '../lib/bancos'
import InputMonto from '../lib/InputMonto'
import { CalendarCheck, Minus, PiggyBank, Plus, Target, Wallet } from 'lucide-react'
import Plan from './planificacion/Plan'
import Presupuesto from './planificacion/Presupuesto'

const PESTANAS = [
  ['plan', PiggyBank, 'Mi plan'],
  ['presupuesto', Wallet, 'Presupuesto'],
  ['metas', Target, 'Metas'],
  ['fijos', CalendarCheck, 'Pagos fijos'],
]

// Planificación: qué hacer con el dinero hasta el próximo pago, presupuesto por categoría, metas y pagos fijos.
export default function Planificacion() {
  const [params, setParams] = useSearchParams()
  const pestana = PESTANAS.find(([id]) => id === params.get('vista'))?.[0] || 'plan'
  return (
    <div className="stack">
      <h2>Planificación</h2>
      <div className="pestanas pestanas-ajustes">
        {PESTANAS.map(([id, Icono, nombre]) => (
          <button key={id} className={pestana === id ? 'activo' : ''} aria-pressed={pestana === id} onClick={() => setParams({ vista: id }, { replace: true })}><Icono size={18} aria-hidden="true" />{nombre}</button>
        ))}
      </div>
      {pestana === 'plan' && <Plan />}
      {pestana === 'presupuesto' && <Presupuesto />}
      {pestana === 'metas' && <Metas />}
      {pestana === 'fijos' && <Fijos />}
    </div>
  )
}

// ---------------- Metas ----------------
function Metas() {
  const metas = useAsync(getMetas, [], 'metas')
  const [form, setForm] = useState(null)
  const [aporte, setAporte] = useState(null)
  if (metas.loading) return <Cargando filas={3} />
  if (metas.error) return <p className="error">{metas.error}</p>
  const activas = metas.data.filter((m) => m.activa)
  const totalAhorrado = activas.reduce((s, m) => s + Number(m.ahorrado), 0)
  const totalObjetivo = activas.reduce((s, m) => s + Number(m.objetivo), 0)

  return (
    <>
      <div className="fila-entre">
        <p className="tenue">Ahorrado en metas activas: <b className="txt">{money(totalAhorrado)}</b> de {money(totalObjetivo)}</p>
        <button className="btn" onClick={() => setForm({ nombre: '', objetivo: '', ahorrado: 0, fecha_limite: '', icono: '🎯', color: '#f59e0b', activa: true })}><Plus size={18} aria-hidden="true" /> Nueva meta</button>
      </div>
      {metas.data.length === 0 && (
        <section className="tarjeta vacio">
          <Target size={32} className="tenue" aria-hidden="true" />
          <p>Aún no tiene metas. Cree una para ahorrar con un objetivo claro: un viaje, un fondo de emergencia o un computador.</p>
        </section>
      )}
      <div className="grid-tarjetas">
        {metas.data.map((m) => {
          const pct = Math.min(100, (m.ahorrado / m.objetivo) * 100)
          const falta = Math.max(0, m.objetivo - m.ahorrado)
          let sugerencia = ''
          if (m.fecha_limite && falta > 0) {
            const meses = Math.max(1, Math.round((new Date(m.fecha_limite) - new Date(hoyCO())) / (30.4 * 864e5)))
            sugerencia = `Ahorre ${money(Math.ceil(falta / meses))} al mes para lograrla a tiempo.`
          }
          return (
            <div key={m.id} className={'tarjeta clara meta-card' + (m.activa ? '' : ' inactiva')}>
              <div className="fila-entre">
                <div className="fila"><span className="meta-icono" style={{ background: m.color + '33' }}>{m.icono}</span><div><b>{m.nombre}</b><br /><small className="tenue">{m.fecha_limite ? `Meta: ${fechaLarga(m.fecha_limite)}` : 'Sin fecha límite'}</small></div></div>
                <button className="btn-link" onClick={() => setForm({ ...m, fecha_limite: m.fecha_limite || '' })}>Editar</button>
              </div>
              <div className="fila-entre"><strong>{money(m.ahorrado)}</strong><span className="tenue">de {money(m.objetivo)}</span></div>
              <div className="barra grande"><div style={{ width: pct + '%', background: m.color }} /></div>
              <small className="tenue">{pct >= 100 ? 'Meta cumplida' : `${Math.round(pct)} % · Faltan ${money(falta)}`}</small>
              {sugerencia && <small className="aviso-suave">{sugerencia}</small>}
              {m.activa && pct < 100 && <div className="fila fila-pareja"><button className="btn-sec" onClick={() => setAporte({ meta: m, signo: 1 })}><Plus size={16} aria-hidden="true" /> Aportar</button><button className="btn-sec" onClick={() => setAporte({ meta: m, signo: -1 })}><Minus size={16} aria-hidden="true" /> Retirar</button></div>}
            </div>
          )
        })}
      </div>
      {form && <FormMeta inicial={form} onClose={() => setForm(null)} onSaved={() => { setForm(null); metas.reload() }} />}
      {aporte && <FormAporte {...aporte} onClose={() => setAporte(null)} onSaved={() => { setAporte(null); metas.reload() }} />}
    </>
  )
}

const COLORES_META = ['#38bdf8', '#22c55e', '#f59e0b', '#a78bfa', '#f472b6', '#f43f5e', '#2dd4bf']
const ICONOS_META = ['🎯', '🛡️', '✈️', '💻', '📱', '🏍️', '🚗', '🏠', '🎓', '💍', '🎁', '🏖️']

function FormMeta({ inicial, onClose, onSaved }) {
  const [m, setM] = useState(inicial)
  const { ocupado, error, guardar: enviar } = useGuardar()
  const set = (k) => (e) => setM({ ...m, [k]: e.target.value })
  const guardar = (e) => {
    e.preventDefault()
    enviar(async () => { await guardarMeta({ ...m, objetivo: Number(m.objetivo), ahorrado: Number(m.ahorrado || 0) }); onSaved() }, 'Meta guardada')
  }
  const borrar = () => { if (confirm('¿Desea eliminar esta meta?')) enviar(async () => { await borrarMeta(m.id); onSaved() }, 'Meta eliminada') }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>{m.id ? 'Editar meta' : 'Nueva meta de ahorro'}</h3>
        <label>Nombre<input value={m.nombre} onChange={set('nombre')} required placeholder="Ej.: Fondo de emergencia" /></label>
        <div className="grid-2">
          <label>Monto objetivo (COP)<InputMonto min={1} value={m.objetivo} onChange={set('objetivo')} required /></label>
          <label>Ya ahorrado (COP)<InputMonto min={0} value={m.ahorrado} onChange={set('ahorrado')} /></label>
          <label>Fecha límite (opcional)<input type="date" value={m.fecha_limite} onChange={set('fecha_limite')} /></label>
          <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={m.activa} onChange={(e) => setM({ ...m, activa: e.target.checked })} /> Meta activa</label>
        </div>
        <div className="campo"><span className="campo-titulo">Ícono</span>
          <div className="iconos-grid">{ICONOS_META.map((i) => <button type="button" key={i} className={m.icono === i ? 'activo' : ''} onClick={() => setM({ ...m, icono: i })}>{i}</button>)}</div>
        </div>
        <div className="campo"><span className="campo-titulo">Color</span>
          <div className="fila">{COLORES_META.map((c) => <button type="button" key={c} className={'color-opcion' + (m.color === c ? ' activo' : '')} style={{ background: c }} onClick={() => setM({ ...m, color: c })} aria-label={c} />)}</div>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="fila-entre">
          {m.id ? <button type="button" className="btn-peligro" disabled={ocupado} onClick={borrar}>Eliminar</button> : <span />}
          <div className="fila"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><BotonGuardar ocupado={ocupado}>Guardar</BotonGuardar></div>
        </div>
      </form>
    </div>
  )
}

function FormAporte({ meta, signo, onClose, onSaved }) {
  const [monto, setMonto] = useState('')
  const { ocupado, error, guardar: enviar } = useGuardar()
  const guardar = (e) => {
    e.preventDefault()
    enviar(async () => {
      await guardarMeta({ id: meta.id, ahorrado: Math.max(0, Number(meta.ahorrado) + signo * Number(monto)) })
      onSaved()
    }, `${signo > 0 ? 'Aporte' : 'Retiro'} de ${money(monto)} guardado`)
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>{signo > 0 ? 'Aportar a' : 'Retirar de'} {meta.nombre}</h3>
        <label>Monto (COP)<InputMonto className="input-monto" min={1} value={monto} onChange={(e) => setMonto(e.target.value)} required autoFocus /></label>
        <small className="tenue">Esto actualiza el progreso de la meta. Si además movió dinero entre cuentas, regístrelo como transferencia en Movimientos.</small>
        {error && <p className="error">{error}</p>}
        <div className="fila-fin"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><BotonGuardar ocupado={ocupado}>{signo > 0 ? 'Aportar' : 'Retirar'}</BotonGuardar></div>
      </form>
    </div>
  )
}

// ---------------- Pagos fijos ----------------
function Fijos() {
  const rec = useAsync(getRecurrentes, [], 'fijos')
  const pend = useAsync(getRecurrentesPendientes, [], 'fijos-pendientes')
  const cat = useAsync(getCatalogos, [], 'catalogos')
  const [form, setForm] = useState(null)
  const registro = useGuardar()
  if (rec.loading || cat.loading) return <Cargando cifras={3} />
  if (rec.error) return <p className="error">{rec.error}</p>
  const activos = rec.data.filter((r) => r.activo)
  const pendientes = Object.fromEntries((pend.data || []).map((p) => [p.id, p]))
  const totalEg = activos.filter((r) => r.tipo === 'egreso').reduce((s, r) => s + Number(r.monto), 0)
  const totalIn = activos.filter((r) => r.tipo === 'ingreso').reduce((s, r) => s + Number(r.monto), 0)
  const cuenta = (id) => cat.data.cuentas.find((c) => c.id === id)
  const categoria = (id) => cat.data.categorias.find((c) => c.id === id)

  const registrar = (r) => registro.guardar(async () => {
    await registrarRecurrente(r.id)
    await Promise.all([rec.reload(), pend.reload()]) // el botón sigue bloqueado hasta que desaparece: así no se registra dos veces
  }, `${r.nombre}: Registrado en Movimientos`)

  return (
    <>
      <div className="kpis kpis-3">
        <div className="tarjeta kpi"><span className="tenue">Gastos fijos / mes</span><strong className="neg">{money(totalEg)}</strong></div>
        <div className="tarjeta kpi"><span className="tenue">Ingresos fijos / mes</span><strong className="pos">{money(totalIn)}</strong></div>
        <div className="tarjeta kpi"><span className="tenue">Margen fijo</span><strong>{money(totalIn - totalEg)}</strong></div>
      </div>
      <div className="fila-entre">
        <p className="tenue">Arriendo, internet, suscripciones, nómina… Regístrelos una vez y márquelos como pagados cada mes.</p>
        <button className="btn" onClick={() => setForm({ nombre: '', tipo: 'egreso', monto: '', dia_mes: 1, cuenta_id: cat.data.cuentas.find((c) => c.activa)?.id, categoria_id: '', modo: 'recordar', activo: true })}><Plus size={18} aria-hidden="true" /> Nuevo pago fijo</button>
      </div>
      {registro.error && <p className="error">{registro.error}</p>}
      <ul className="tarjeta clara lista-movs">
        {activos.length === 0 && <li className="tenue">Aún no hay pagos fijos registrados.</li>}
        {activos.map((r) => {
          const p = pendientes[r.id]
          return (
            <li key={r.id}>
              <span className="mov-icono">{categoria(r.categoria_id)?.icono || <CalendarCheck size={18} aria-hidden="true" />}</span>
              <div className="mov-info" onClick={() => setForm(r)}>
                <b>{r.nombre}</b>
                <small className="tenue">Día {r.dia_mes} de cada mes · {cuenta(r.cuenta_id)?.nombre}</small>
                <small className={p?.dias_faltan < 0 ? 'neg' : p ? 'tenue' : 'pos'}>{p ? (p.dias_faltan < 0 ? `Vencido hace ${-p.dias_faltan} ${p.dias_faltan === -1 ? 'día' : 'días'}` : p.dias_faltan === 0 ? 'Vence hoy' : p.dias_faltan === 1 ? 'Vence mañana' : `Vence en ${p.dias_faltan} días`) : 'Pagado este mes'}</small>
              </div>
              <div className="col-der">
                <span className={'mov-monto ' + (r.tipo === 'ingreso' ? 'pos' : 'neg')}>{money(r.monto)}</span>
                {p && <button className="btn-sec btn-mini" disabled={registro.ocupado} onClick={() => registrar(r)}>{r.tipo === 'ingreso' ? 'Recibido' : 'Pagado'}</button>}
              </div>
            </li>
          )
        })}
      </ul>
      {form && <FormFijo inicial={form} cat={cat.data} onClose={() => setForm(null)} onSaved={() => { setForm(null); rec.reload(); pend.reload() }} />}
    </>
  )
}

function FormFijo({ inicial, cat, onClose, onSaved }) {
  const [r, setR] = useState(inicial)
  const { ocupado, error, guardar: enviar } = useGuardar()
  const set = (k) => (e) => setR({ ...r, [k]: e.target.value })
  const guardar = (e) => {
    e.preventDefault()
    enviar(async () => { await guardarRecurrente({ ...r, monto: Number(r.monto), dia_mes: Number(r.dia_mes) }); onSaved() }, 'Pago fijo guardado')
  }
  const borrar = () => { if (confirm('¿Desea dejar de seguir este pago fijo?')) enviar(async () => { await borrarRecurrente(r.id); onSaved() }, 'Pago fijo eliminado') }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>{r.id ? 'Editar pago fijo' : 'Nuevo pago fijo'}</h3>
        <div className="segmentado">
          <button type="button" className={r.tipo === 'egreso' ? 'activo' : ''} onClick={() => setR({ ...r, tipo: 'egreso', categoria_id: '' })}>Gasto fijo</button>
          <button type="button" className={r.tipo === 'ingreso' ? 'activo' : ''} onClick={() => setR({ ...r, tipo: 'ingreso', categoria_id: '' })}>Ingreso fijo</button>
        </div>
        <label>Nombre<input value={r.nombre} onChange={set('nombre')} required placeholder="Ej.: Arriendo, Netflix, nómina" /></label>
        <div className="grid-2">
          <label>Monto (COP)<InputMonto min={1} value={r.monto} onChange={set('monto')} required /></label>
          <label>Día del mes<input type="number" min="1" max="31" value={r.dia_mes} onChange={set('dia_mes')} required /></label>
          <label>Categoría
            <select value={r.categoria_id || ''} onChange={set('categoria_id')}>
              <option value="">Sin categoría</option>
              {cat.categorias.filter((c) => c.tipo === r.tipo && c.activa).map((c) => <option key={c.id} value={c.id}>{c.icono} {c.nombre}</option>)}
            </select>
          </label>
        </div>
        <div className="campo"><span className="campo-titulo">Cuenta</span>
          <div className="chips">
            {cat.cuentas.filter((c) => c.activa).map((c) => (
              <button type="button" key={c.id} className={'chip-opcion' + (String(r.cuenta_id) === String(c.id) ? ' activo' : '')} onClick={() => setR({ ...r, cuenta_id: c.id })}>
                <BancoLogo banco={c.banco} color={c.color} nombre={c.nombre} size={22} />{c.nombre}
              </button>
            ))}
          </div>
        </div>
        <label>Modo
          <select value={r.modo} onChange={set('modo')}>
            <option value="recordar">Recordarme (yo lo marco como pagado)</option>
            <option value="auto">Automático (se registra solo ese día)</option>
          </select>
        </label>
        {error && <p className="error">{error}</p>}
        <div className="fila-entre">
          {r.id ? <button type="button" className="btn-peligro" disabled={ocupado} onClick={borrar}>Eliminar</button> : <span />}
          <div className="fila"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><BotonGuardar ocupado={ocupado}>Guardar</BotonGuardar></div>
        </div>
      </form>
    </div>
  )
}
