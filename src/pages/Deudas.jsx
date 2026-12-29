import { useState } from 'react'
import { getDeudas, guardarDeuda, getCatalogos, guardarMovimiento, guardarTercero } from '../lib/data'
import { useAsync } from '../lib/useAsync'
import Cargando from '../lib/Cargando'
import { useGuardar, BotonGuardar } from '../lib/guardar'
import { money, fechaLarga, hoyCO } from '../lib/format'
import { ESTADO_DEUDA, cap } from '../lib/etiquetas'
import InputMonto from '../lib/InputMonto'
import { ArrowDownLeft, ArrowUpRight, ChevronDown, Plus } from 'lucide-react'

// Deudas y préstamos. Una deuda "pausada" es la que pagas cuando puedas:
// no cuenta en los totales activos ni genera alertas de vencimiento.
// Los abonos son movimientos normales ligados a la deuda (deuda_rol = 'abono'),
// así el saldo de tus cuentas siempre cuadra.
export default function Deudas() {
  const deudas = useAsync(getDeudas, [], 'deudas')
  const cat = useAsync(getCatalogos, [], 'catalogos')
  const [form, setForm] = useState(null)
  const estado = useGuardar()
  const [abono, setAbono] = useState(null)
  const [verSaldadas, setVerSaldadas] = useState(false)
  const [pestana, setPestana] = useState('me_deben')
  const [abiertas, setAbiertas] = useState(() => new Set())
  const alternar = (id) => setAbiertas((a) => { const n = new Set(a); n.has(id) ? n.delete(id) : n.add(id); return n })

  if (deudas.loading || cat.loading) return <Cargando cifras={2} filas={3} />
  if (deudas.error) return <p className="error">{deudas.error}</p>

  const lista = deudas.data.filter((d) => verSaldadas || d.estado !== 'saldada')
  const grupo = (dir) => lista.filter((d) => d.direccion === dir)
  const cambiarEstado = (d, nuevo) => estado.guardar(async () => { await guardarDeuda({ id: d.id, estado: nuevo }); await deudas.reload() }, `Deuda ${ESTADO_DEUDA[nuevo].toLowerCase()}`)

  const bloque = (items) => (
    <section className="tarjeta">
      {items.length === 0 && <p className="tenue">No hay registros en esta sección.</p>}
      {items.map((d) => {
        const vencida = d.estado === 'activa' && d.fecha_limite && d.fecha_limite < hoyCO() && d.pendiente > 0
        const pct = d.total > 0 ? (d.abonado / d.total) * 100 : 0
        return (
          <div key={d.id} className={'deuda ' + d.estado + (abiertas.has(d.id) ? ' abierta' : '')}>
            <button type="button" className="deuda-cabeza" onClick={() => alternar(d.id)} aria-expanded={abiertas.has(d.id)}>
              <div className="deuda-titulo">
                <b>{d.tercero}</b>
                <span className={'chip ' + (vencida ? 'neg' : '')}>{vencida ? 'Vencida' : ESTADO_DEUDA[d.estado]}</span>
                {d.descripcion && <small className="tenue deuda-desc">{cap(d.descripcion)}</small>}
              </div>
              <div className="deuda-monto">
                <b>{money(d.pendiente)}</b>
                <ChevronDown size={18} className="deuda-flecha" aria-hidden="true" />
              </div>
            </button>
            <div className="barra"><div style={{ width: pct + '%', background: '#d9691a' }} /></div>
            {abiertas.has(d.id) && (
              <div className="deuda-detalle">
                <dl className="deuda-datos">
                  <div><dt>Total</dt><dd>{money(d.total)}</dd></div>
                  <div><dt>Abonado</dt><dd>{money(d.abonado)} <small>({Math.round(pct)}%)</small></dd></div>
                  <div><dt>Pendiente</dt><dd><b>{money(d.pendiente)}</b></dd></div>
                  <div><dt>Desde</dt><dd>{fechaLarga(d.fecha)}</dd></div>
                  {d.fecha_limite && <div><dt>Fecha límite</dt><dd>{fechaLarga(d.fecha_limite)}</dd></div>}
                </dl>
                <div className="fila deuda-acciones">
                  {d.estado !== 'saldada' && d.pendiente > 0 && <button className="btn-sec" onClick={() => setAbono(d)}>Abonar</button>}
                  {d.estado === 'activa' && <button className="btn-sec" disabled={estado.ocupado} onClick={() => cambiarEstado(d, 'pausada')}>Pausar</button>}
                  {d.estado === 'pausada' && <button className="btn-sec" disabled={estado.ocupado} onClick={() => cambiarEstado(d, 'activa')}>Reactivar</button>}
                  {d.estado !== 'saldada' && <button className="btn-sec" disabled={estado.ocupado} onClick={() => cambiarEstado(d, 'saldada')}>Saldar</button>}
                  <button className="btn-sec" onClick={() => setForm(d)}>Editar</button>
                </div>
              </div>
            )}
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
          <label className="check"><input type="checkbox" checked={verSaldadas} onChange={(e) => setVerSaldadas(e.target.checked)} /> Mostrar saldadas</label>
          <button className="btn" onClick={() => setForm({ direccion: pestana, estado: 'activa', fecha: hoyCO(), monto_base: '' })}><Plus size={18} aria-hidden="true" /> Nueva deuda</button>
        </div>
      </header>
      <div className="pestanas">
        <button className={pestana === 'me_deben' ? 'activo' : ''} onClick={() => setPestana('me_deben')}>
          <span className="icono-texto"><ArrowDownLeft size={18} aria-hidden="true" /> Por cobrar</span><b className="pos">{money(grupo('me_deben').filter((x) => x.estado !== 'saldada').reduce((s, x) => s + Number(x.pendiente), 0))}</b>
        </button>
        <button className={pestana === 'debo' ? 'activo' : ''} onClick={() => setPestana('debo')}>
          <span className="icono-texto"><ArrowUpRight size={18} aria-hidden="true" /> Por pagar</span><b className="neg">{money(grupo('debo').filter((x) => x.estado !== 'saldada').reduce((s, x) => s + Number(x.pendiente), 0))}</b>
        </button>
      </div>
      {estado.error && <p className="error">{estado.error}</p>}
      {bloque(grupo(pestana))}
      {form && <FormDeuda inicial={form} terceros={cat.data.terceros} onClose={() => setForm(null)} onSaved={() => { setForm(null); deudas.reload(); cat.reload() }} />}
      {abono && <FormAbono deuda={abono} cuentas={cat.data.cuentas} onClose={() => setAbono(null)} onSaved={() => { setAbono(null); deudas.reload() }} />}
    </div>
  )
}

function FormDeuda({ inicial, terceros, onClose, onSaved }) {
  const [d, setD] = useState(inicial)
  const { ocupado, error, guardar: enviar } = useGuardar()
  const set = (k) => (e) => setD({ ...d, [k]: e.target.value })
  // Si la deuda ya tiene movimientos ligados, cambiar Por Pagar / Por Cobrar invertiría sus abonos.
  const conMovimientos = !!d.id && !!d.ultimo_movimiento
  // El monto base no puede quedar por debajo de lo ya abonado menos lo prestado por movimientos.
  const minBase = d.id ? Math.max(0, Number(d.abonado || 0) - (Number(d.total || 0) - Number(inicial.monto_base || 0))) : 0
  const guardar = (e) => {
    e.preventDefault()
    enviar(async () => {
      let tercero_id = d.tercero_id
      if (tercero_id === 'nuevo') tercero_id = (await guardarTercero(d.nuevo_tercero)).id
      const { tercero, total, abonado, pendiente, ultimo_movimiento, creado, nuevo_tercero, ...fila } = d
      await guardarDeuda({ ...fila, tercero_id, monto_base: Number(d.monto_base || 0) })
      onSaved()
    }, 'Deuda guardada')
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>{d.id ? 'Editar deuda' : 'Nueva deuda'}</h3>
        <div className="segmentado">
          <button type="button" disabled={conMovimientos} className={d.direccion === 'debo' ? 'activo' : ''} onClick={() => setD({ ...d, direccion: 'debo' })}>Por pagar</button>
          <button type="button" disabled={conMovimientos} className={d.direccion === 'me_deben' ? 'activo' : ''} onClick={() => setD({ ...d, direccion: 'me_deben' })}>Por cobrar</button>
        </div>
        {conMovimientos && <small className="tenue">La dirección no se puede cambiar porque esta deuda ya tiene préstamos o abonos registrados.</small>}
        <div className="grid-2">
          <label>Persona o entidad
            <select value={d.tercero_id || ''} onChange={set('tercero_id')} required>
              <option value="">—</option>{terceros.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}<option value="nuevo">+ Agregar nueva…</option>
            </select>
          </label>
          {d.tercero_id === 'nuevo' && <label>Nombre<input value={d.nuevo_tercero || ''} onChange={set('nuevo_tercero')} required /></label>}
          <label>Monto (COP)<InputMonto min={minBase} value={d.monto_base} onChange={set('monto_base')} required /></label>
          <label>Fecha<input type="date" value={d.fecha} onChange={set('fecha')} /></label>
          <label>Fecha límite (opcional)<input type="date" value={d.fecha_limite || ''} onChange={set('fecha_limite')} /></label>
          <label>Estado
            <select value={d.estado} onChange={set('estado')}><option value="activa">Activa</option><option value="pausada">Pausada (pago flexible)</option><option value="saldada">Saldada</option></select>
          </label>
        </div>
        <label>Descripción<input value={d.descripcion || ''} onChange={set('descripcion')} /></label>
        <small className="tenue">Este monto no afecta los saldos de sus cuentas. Si el dinero entró o salió de una cuenta, regístrelo también como movimiento.</small>
        {error && <p className="error">{error}</p>}
        <div className="fila-fin"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><BotonGuardar ocupado={ocupado}>Guardar</BotonGuardar></div>
      </form>
    </div>
  )
}

function FormAbono({ deuda, cuentas, onClose, onSaved }) {
  const [monto, setMonto] = useState(deuda.pendiente)
  const [cuenta_id, setCuenta] = useState(cuentas[0]?.id)
  const [fecha, setFecha] = useState(hoyCO())
  const { ocupado, error, guardar: enviar } = useGuardar()
  const guardar = (e) => {
    e.preventDefault()
    enviar(async () => {
      await guardarMovimiento({
        tipo: deuda.direccion === 'debo' ? 'egreso' : 'ingreso',
        monto: Number(monto), cuenta_id, fecha, deuda_id: deuda.id, deuda_rol: 'abono',
        tercero_id: deuda.tercero_id, descripcion: `Abono deuda: ${deuda.descripcion || deuda.tercero}`,
      })
      onSaved()
    }, `Abono de ${money(monto)} registrado`)
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>{deuda.direccion === 'debo' ? 'Registrar pago a' : 'Registrar cobro a'} {deuda.tercero}</h3>
        <p className="tenue">Pendiente: {money(deuda.pendiente)}</p>
        <div className="grid-2">
          <label>Monto<InputMonto className="input-monto" min={1} max={deuda.pendiente} value={monto} onChange={(e) => setMonto(e.target.value)} required /></label>
          <label>Fecha<input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
          <label>Cuenta<select value={cuenta_id} onChange={(e) => setCuenta(e.target.value)}>{cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="fila-fin"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><BotonGuardar ocupado={ocupado}>Registrar abono</BotonGuardar></div>
      </form>
    </div>
  )
}
