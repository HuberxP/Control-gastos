import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getCatalogos, getMovimientos, guardarMovimiento, borrarMovimiento, revisarTope, guardarTercero } from '../lib/data'
import { useAsync } from '../lib/useAsync'
import { money, fechaLarga, hoyCO, rangoMes } from '../lib/format'
import { TIPO_MOV, cap } from '../lib/etiquetas'

const vacio = () => ({ tipo: 'egreso', fecha: hoyCO(), monto: '', cuenta_id: '', cuenta_destino_id: '', categoria_id: '', tercero_id: '', lugar: '', descripcion: '' })

export default function Movimientos() {
  const [params, setParams] = useSearchParams()
  const [mes, setMes] = useState(hoyCO().slice(0, 7))
  const [filtros, setFiltros] = useState({ tipo: '', categoria_id: '', cuenta_id: '', texto: '' })
  const [editando, setEditando] = useState(null)
  const [verFiltros, setVerFiltros] = useState(false)
  useEffect(() => { if (params.get('nuevo')) setEditando(vacio()) }, [params])

  const cat = useAsync(getCatalogos)
  const [desde, hasta] = mes ? rangoMes(mes) : [null, null]
  const movs = useAsync(() => getMovimientos({ desde, hasta, ...filtros }), [mes, JSON.stringify(filtros)])

  const totales = useMemo(() => {
    const t = { ingreso: 0, egreso: 0 }
    for (const m of movs.data || []) if (!m.deuda_id && t[m.tipo] !== undefined) t[m.tipo] += Number(m.monto)
    return t
  }, [movs.data])

  const cerrar = () => { setEditando(null); if (params.get('nuevo')) setParams({}) }

  return (
    <div className="stack">
      <header className="fila-entre">
        <h2>Movimientos</h2>
        <div className="fila">
          <button className="btn-sec solo-movil" onClick={() => setVerFiltros(!verFiltros)}>Filtros</button>
          <button className="btn solo-escritorio" onClick={() => setEditando(vacio())}>+ Nuevo Movimiento</button>
        </div>
      </header>

      <div className={'tarjeta filtros' + (verFiltros ? ' abierto' : '')}>
        <input type="month" value={mes} onChange={(e) => setMes(e.target.value)} title="Vacío = todos los meses" />
        <select value={filtros.tipo} onChange={(e) => setFiltros({ ...filtros, tipo: e.target.value })}>
          <option value="">Todos los Tipos</option><option value="egreso">Egresos</option><option value="ingreso">Ingresos</option><option value="transferencia">Transferencias</option>
        </select>
        <select value={filtros.categoria_id} onChange={(e) => setFiltros({ ...filtros, categoria_id: e.target.value })}>
          <option value="">Todas las Categorías</option>
          {cat.data?.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
        <select value={filtros.cuenta_id} onChange={(e) => setFiltros({ ...filtros, cuenta_id: e.target.value })}>
          <option value="">Todas las Cuentas</option>
          {cat.data?.cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
        <input placeholder="Buscar por descripción o lugar" value={filtros.texto} onChange={(e) => setFiltros({ ...filtros, texto: e.target.value })} />
      </div>

      <div className="kpis kpis-3">
        <div className="tarjeta kpi"><span className="tenue">Ingresos</span><strong className="pos">{money(totales.ingreso)}</strong></div>
        <div className="tarjeta kpi"><span className="tenue">Egresos</span><strong className="neg">{money(totales.egreso)}</strong></div>
        <div className="tarjeta kpi"><span className="tenue">Balance</span><strong>{money(totales.ingreso - totales.egreso)}</strong></div>
      </div>

      {movs.error && <p className="error">{movs.error}</p>}
      <ul className="tarjeta lista-movs solo-movil">
        {movs.loading && <li>Cargando…</li>}
        {!movs.loading && movs.data?.length === 0 && <li className="tenue">No hay movimientos para los filtros seleccionados.</li>}
        {movs.data?.map((m) => (
          <li key={m.id} onClick={() => setEditando({ ...vacio(), ...m })}>
            <div className="mov-info">
              <b>{cap(m.descripcion || m.lugar) || (m.tipo === 'transferencia' ? 'Transferencia' : m.categoria || 'Movimiento')}</b>
              <small className="tenue">{fechaLarga(m.fecha)} · {m.tipo === 'transferencia' ? `${m.cuenta} → ${m.cuenta_destino}` : `${m.categoria || 'Sin Categoría'} · ${m.cuenta}`}{m.deuda_id ? ' · Deuda' : ''}</small>
            </div>
            <span className={'mov-monto ' + (m.tipo === 'ingreso' ? 'pos' : m.tipo === 'egreso' ? 'neg' : '')}>{m.tipo === 'egreso' ? '−' : m.tipo === 'ingreso' ? '+' : ''}{money(m.monto)}</span>
          </li>
        ))}
      </ul>

      <div className="tarjeta sin-padding solo-escritorio">
        <table className="tabla">
          <thead><tr><th>Fecha</th><th>Detalle</th><th>Categoría</th><th>Cuenta</th><th className="der">Monto</th></tr></thead>
          <tbody>
            {movs.loading && <tr><td colSpan={5}>Cargando…</td></tr>}
            {!movs.loading && movs.data?.length === 0 && <tr><td colSpan={5} className="tenue">No hay movimientos para los filtros seleccionados.</td></tr>}
            {movs.data?.map((m) => (
              <tr key={m.id} onClick={() => setEditando({ ...vacio(), ...m })} className="clic">
                <td>{fechaLarga(m.fecha)}</td>
                <td>{cap(m.descripcion || m.lugar) || <span className="tenue">—</span>}{m.tercero && <span className="chip">{m.tercero}</span>}{m.deuda_id && <span className="chip">Deuda</span>}</td>
                <td>{m.tipo === 'transferencia' ? 'Transferencia' : m.categoria || <span className="tenue">Sin Categoría</span>}</td>
                <td>{m.cuenta}{m.cuenta_destino && ` → ${m.cuenta_destino}`}</td>
                <td className={'der ' + (m.tipo === 'ingreso' ? 'pos' : m.tipo === 'egreso' ? 'neg' : '')}>{m.tipo === 'egreso' ? '−' : m.tipo === 'ingreso' ? '+' : ''}{money(m.monto)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editando && cat.data && (
        <FormMovimiento inicial={editando} cat={cat.data} onClose={cerrar} onSaved={() => { cerrar(); movs.reload(); cat.reload() }} />
      )}
    </div>
  )
}

function FormMovimiento({ inicial, cat, onClose, onSaved }) {
  const [m, setM] = useState({ ...inicial, cuenta_id: inicial.cuenta_id || cat.cuentas[0]?.id || '' })
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [guardando, setGuardando] = useState(false)
  const set = (k) => (e) => setM({ ...m, [k]: e.target.value })
  const cats = cat.categorias.filter((c) => c.tipo === m.tipo)

  const chequearTope = async (categoria_id, monto) => {
    setAviso('')
    if (m.tipo !== 'egreso' || !categoria_id || !monto || m.id) return
    const t = await revisarTope(Number(categoria_id), Number(monto)).catch(() => null)
    if (t?.superado) setAviso(`Atención: con este gasto, ${t.categoria} alcanza ${money(t.nuevo_total)} y supera su tope mensual de ${money(t.tope)}.`)
  }

  const nuevoTercero = async () => {
    const nombre = prompt('Nombre de la persona o entidad')
    if (!nombre) return
    const t = await guardarTercero(nombre)
    cat.terceros.push(t)
    setM({ ...m, tercero_id: t.id })
  }

  const guardar = async (e) => {
    e.preventDefault()
    setGuardando(true); setError('')
    try {
      const { cuenta, cuenta_destino, categoria, tercero, deuda_direccion, creado, usuario, origen, ...fila } = m
      await guardarMovimiento({ ...fila, monto: Number(m.monto) })
      onSaved()
    } catch (err) { setError(err.message) } finally { setGuardando(false) }
  }

  const borrar = async () => {
    if (!confirm('¿Desea eliminar este movimiento? Esta acción no se puede deshacer.')) return
    try { await borrarMovimiento(m.id); onSaved() } catch (err) { setError(err.message) }
  }

  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>{m.id ? 'Editar Movimiento' : 'Nuevo Movimiento'}</h3>
        <div className="segmentado">
          {['egreso', 'ingreso', 'transferencia'].map((t) => (
            <button type="button" key={t} className={m.tipo === t ? 'activo' : ''} onClick={() => setM({ ...m, tipo: t, categoria_id: '' })}>{TIPO_MOV[t]}</button>
          ))}
        </div>
        <div className="grid-2">
          <label>Monto (COP)<input type="number" min="1" step="1" inputMode="numeric" value={m.monto} onChange={set('monto')} onBlur={() => chequearTope(m.categoria_id, m.monto)} required autoFocus /></label>
          <label>Fecha<input type="date" value={m.fecha} onChange={set('fecha')} required /></label>
          <label>{m.tipo === 'transferencia' ? 'Cuenta de Origen' : 'Cuenta'}
            <select value={m.cuenta_id} onChange={set('cuenta_id')} required>{cat.cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
          </label>
          {m.tipo === 'transferencia' ? (
            <label>Cuenta de Destino
              <select value={m.cuenta_destino_id || ''} onChange={set('cuenta_destino_id')} required>
                <option value="">—</option>{cat.cuentas.filter((c) => String(c.id) !== String(m.cuenta_id)).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </label>
          ) : (
            <label>Categoría
              <select value={m.categoria_id || ''} onChange={(e) => { set('categoria_id')(e); chequearTope(e.target.value, m.monto) }}>
                <option value="">Sin Categoría</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.icono ? c.icono + ' ' : ''}{c.nombre}</option>)}
              </select>
            </label>
          )}
          <label>Lugar<input value={m.lugar || ''} onChange={set('lugar')} placeholder="Ej.: D1, Rappi" /></label>
          <label>Persona o Entidad
            <div className="fila"><select value={m.tercero_id || ''} onChange={set('tercero_id')}><option value="">—</option>{cat.terceros.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}</select>
            <button type="button" className="btn-sec" onClick={nuevoTercero}>+</button></div>
          </label>
        </div>
        <label>Descripción<input value={m.descripcion || ''} onChange={set('descripcion')} placeholder="Detalle del movimiento" /></label>
        {aviso && <p className="aviso">{aviso}</p>}
        {error && <p className="error">{error}</p>}
        <div className="fila-entre">
          {m.id ? <button type="button" className="btn-peligro" onClick={borrar}>Eliminar</button> : <span />}
          <div className="fila"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><button className="btn" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button></div>
        </div>
      </form>
    </div>
  )
}
