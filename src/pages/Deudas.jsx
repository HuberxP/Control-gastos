import { useState } from 'react'
import { getDeudas, guardarDeuda, getCatalogos, guardarMovimiento, guardarTercero } from '../lib/data'
import { useAsync } from '../lib/useAsync'
import { money, fechaLarga, hoyCO } from '../lib/format'

// Deudas y préstamos. Una deuda "pausada" es la que pagas cuando puedas:
// no cuenta en los totales activos ni genera alertas de vencimiento.
// Los abonos son movimientos normales ligados a la deuda (deuda_rol = 'abono'),
// así el saldo de tus cuentas siempre cuadra.
export default function Deudas() {
  const deudas = useAsync(getDeudas)
  const cat = useAsync(getCatalogos)
  const [form, setForm] = useState(null)
  const [abono, setAbono] = useState(null)
  const [verSaldadas, setVerSaldadas] = useState(false)

  if (deudas.loading || cat.loading) return <p>Cargando…</p>
  if (deudas.error) return <p className="error">{deudas.error}</p>

  const lista = deudas.data.filter((d) => verSaldadas || d.estado !== 'saldada')
  const grupo = (dir) => lista.filter((d) => d.direccion === dir)
  const cambiarEstado = async (d, estado) => { await guardarDeuda({ id: d.id, estado }); deudas.reload() }

  const Bloque = ({ titulo, items, clase }) => (
    <section className="tarjeta">
      <h3>{titulo} <span className={clase}>{money(items.filter((d) => d.estado === 'activa').reduce((s, d) => s + Number(d.pendiente), 0))}</span></h3>
      {items.length === 0 && <p className="tenue">Nada por aquí.</p>}
      {items.map((d) => {
        const vencida = d.estado === 'activa' && d.fecha_limite && d.fecha_limite < hoyCO() && d.pendiente > 0
        const pct = d.total > 0 ? (d.abonado / d.total) * 100 : 0
        return (
          <div key={d.id} className={'deuda ' + d.estado}>
            <div className="fila-entre">
              <div><b>{d.tercero}</b> {d.descripcion && <span className="tenue">· {d.descripcion}</span>}
                <span className={'chip ' + (vencida ? 'neg' : '')}>{vencida ? 'vencida' : d.estado}</span></div>
              <b>{money(d.pendiente)}</b>
            </div>
            <div className="barra"><div style={{ width: pct + '%', background: '#22c55e' }} /></div>
            <div className="fila-entre">
              <small className="tenue">Total {money(d.total)} · abonado {money(d.abonado)} · desde {fechaLarga(d.fecha)}{d.fecha_limite && ` · límite ${fechaLarga(d.fecha_limite)}`}</small>
              <div className="fila">
                {d.estado !== 'saldada' && d.pendiente > 0 && <button className="btn-sec" onClick={() => setAbono(d)}>Abonar</button>}
                {d.estado === 'activa' && <button className="btn-sec" onClick={() => cambiarEstado(d, 'pausada')}>Pausar</button>}
                {d.estado === 'pausada' && <button className="btn-sec" onClick={() => cambiarEstado(d, 'activa')}>Reactivar</button>}
                {d.estado !== 'saldada' && <button className="btn-sec" onClick={() => cambiarEstado(d, 'saldada')}>Saldar</button>}
                <button className="btn-sec" onClick={() => setForm(d)}>Editar</button>
              </div>
            </div>
          </div>
        )
      })}
    </section>
  )

  return (
    <div className="stack">
      <header className="fila-entre">
        <h2>Deudas y préstamos</h2>
        <div className="fila">
          <label className="check"><input type="checkbox" checked={verSaldadas} onChange={(e) => setVerSaldadas(e.target.checked)} /> Ver saldadas</label>
          <button className="btn" onClick={() => setForm({ direccion: 'debo', estado: 'activa', fecha: hoyCO(), monto_base: '' })}>+ Nueva</button>
        </div>
      </header>
      <div className="grid-2">
        <Bloque titulo="Yo debo" items={grupo('debo')} clase="neg" />
        <Bloque titulo="Me deben" items={grupo('me_deben')} clase="pos" />
      </div>
      {form && <FormDeuda inicial={form} terceros={cat.data.terceros} onClose={() => setForm(null)} onSaved={() => { setForm(null); deudas.reload(); cat.reload() }} />}
      {abono && <FormAbono deuda={abono} cuentas={cat.data.cuentas} onClose={() => setAbono(null)} onSaved={() => { setAbono(null); deudas.reload() }} />}
    </div>
  )
}

function FormDeuda({ inicial, terceros, onClose, onSaved }) {
  const [d, setD] = useState(inicial)
  const [error, setError] = useState('')
  const set = (k) => (e) => setD({ ...d, [k]: e.target.value })
  const guardar = async (e) => {
    e.preventDefault()
    try {
      let tercero_id = d.tercero_id
      if (tercero_id === 'nuevo') tercero_id = (await guardarTercero(d.nuevo_tercero)).id
      const { tercero, total, abonado, pendiente, ultimo_movimiento, creado, nuevo_tercero, ...fila } = d
      await guardarDeuda({ ...fila, tercero_id, monto_base: Number(d.monto_base || 0) })
      onSaved()
    } catch (err) { setError(err.message) }
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>{d.id ? 'Editar deuda' : 'Nueva deuda'}</h3>
        <div className="segmentado">
          <button type="button" className={d.direccion === 'debo' ? 'activo' : ''} onClick={() => setD({ ...d, direccion: 'debo' })}>Yo debo</button>
          <button type="button" className={d.direccion === 'me_deben' ? 'activo' : ''} onClick={() => setD({ ...d, direccion: 'me_deben' })}>Me deben</button>
        </div>
        <div className="grid-2">
          <label>Persona/entidad
            <select value={d.tercero_id || ''} onChange={set('tercero_id')} required>
              <option value="">—</option>{terceros.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}<option value="nuevo">+ Nueva…</option>
            </select>
          </label>
          {d.tercero_id === 'nuevo' && <label>Nombre<input value={d.nuevo_tercero || ''} onChange={set('nuevo_tercero')} required /></label>}
          <label>Monto (COP)<input type="number" min="0" value={d.monto_base} onChange={set('monto_base')} required /></label>
          <label>Fecha<input type="date" value={d.fecha} onChange={set('fecha')} /></label>
          <label>Fecha límite (opcional)<input type="date" value={d.fecha_limite || ''} onChange={set('fecha_limite')} /></label>
          <label>Estado
            <select value={d.estado} onChange={set('estado')}><option value="activa">Activa</option><option value="pausada">Pausada (pago cuando pueda)</option><option value="saldada">Saldada</option></select>
          </label>
        </div>
        <label>Descripción<input value={d.descripcion || ''} onChange={set('descripcion')} /></label>
        <small className="tenue">El monto aquí no mueve tus cuentas. Si el dinero sí entró o salió de una cuenta, regístralo también como movimiento.</small>
        {error && <p className="error">{error}</p>}
        <div className="fila-fin"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><button className="btn">Guardar</button></div>
      </form>
    </div>
  )
}

function FormAbono({ deuda, cuentas, onClose, onSaved }) {
  const [monto, setMonto] = useState(deuda.pendiente)
  const [cuenta_id, setCuenta] = useState(cuentas[0]?.id)
  const [fecha, setFecha] = useState(hoyCO())
  const [error, setError] = useState('')
  const guardar = async (e) => {
    e.preventDefault()
    try {
      await guardarMovimiento({
        tipo: deuda.direccion === 'debo' ? 'egreso' : 'ingreso',
        monto: Number(monto), cuenta_id, fecha, deuda_id: deuda.id, deuda_rol: 'abono',
        tercero_id: deuda.tercero_id, descripcion: `Abono deuda: ${deuda.descripcion || deuda.tercero}`,
      })
      onSaved()
    } catch (err) { setError(err.message) }
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>{deuda.direccion === 'debo' ? 'Pagar a' : 'Recibir de'} {deuda.tercero}</h3>
        <p className="tenue">Pendiente: {money(deuda.pendiente)}</p>
        <div className="grid-2">
          <label>Monto<input type="number" min="1" max={deuda.pendiente} value={monto} onChange={(e) => setMonto(e.target.value)} required /></label>
          <label>Fecha<input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
          <label>Cuenta<select value={cuenta_id} onChange={(e) => setCuenta(e.target.value)}>{cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="fila-fin"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><button className="btn">Registrar abono</button></div>
      </form>
    </div>
  )
}
