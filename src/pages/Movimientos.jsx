import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getCatalogos, getMovimientos, guardarMovimiento, borrarMovimiento, revisarTope, guardarTercero, exportarCSV } from '../lib/data'
import { BancoLogo } from '../lib/bancos'
import { useAsync } from '../lib/useAsync'
import { money, fechaLarga, hoyCO, rangoMes } from '../lib/format'
import { TIPO_MOV, cap } from '../lib/etiquetas'
import InputMonto from '../lib/InputMonto'

const vacio = () => ({ tipo: 'egreso', fecha: hoyCO(), monto: '', cuenta_id: '', cuenta_destino_id: '', categoria_id: '', tercero_id: '', lugar: '', descripcion: '' })

export default function Movimientos() {
  const [params, setParams] = useSearchParams()
  // Periodo: un mes, un año completo o todo el historial
  const [periodo, setPeriodo] = useState('mes')
  const [mes, setMes] = useState(hoyCO().slice(0, 7))
  const [anio, setAnio] = useState(hoyCO().slice(0, 4))
  const [filtros, setFiltros] = useState({ tipo: '', categoria_id: '', cuenta_id: '', texto: '' })
  const [editando, setEditando] = useState(null)
  const [verFiltros, setVerFiltros] = useState(false)
  useEffect(() => { if (params.get('nuevo')) setEditando(vacio()) }, [params])

  const cat = useAsync(getCatalogos)
  const [desde, hasta] =
    periodo === 'mes' && mes ? rangoMes(mes) : periodo === 'anio' ? [`${anio}-01-01`, `${anio}-12-31`] : [null, null]
  const movs = useAsync(() => getMovimientos({ desde, hasta, ...filtros }), [desde, hasta, JSON.stringify(filtros)])
  const anios = Array.from({ length: 6 }, (_, i) => String(Number(hoyCO().slice(0, 4)) - i))
  const hayFiltros = filtros.tipo || filtros.categoria_id || filtros.cuenta_id || filtros.texto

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
        <label>Periodo
          <select value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
            <option value="mes">Por Mes</option><option value="anio">Por Año</option><option value="todo">Todo el Historial</option>
          </select>
        </label>
        {periodo === 'mes' && <label>Mes<input type="month" value={mes} onChange={(e) => setMes(e.target.value)} /></label>}
        {periodo === 'anio' && (
          <label>Año<select value={anio} onChange={(e) => setAnio(e.target.value)}>{anios.map((a) => <option key={a}>{a}</option>)}</select></label>
        )}
        <label>Tipo
          <select value={filtros.tipo} onChange={(e) => setFiltros({ ...filtros, tipo: e.target.value })}>
            <option value="">Todos</option><option value="egreso">Egresos</option><option value="ingreso">Ingresos</option><option value="transferencia">Transferencias</option>
          </select>
        </label>
        <label>Categoría
          <select value={filtros.categoria_id} onChange={(e) => setFiltros({ ...filtros, categoria_id: e.target.value })}>
            <option value="">Todas</option>
            {cat.data?.categorias.map((c) => <option key={c.id} value={c.id}>{c.icono ? c.icono + ' ' : ''}{c.nombre}</option>)}
          </select>
        </label>
        <label>Cuenta
          <select value={filtros.cuenta_id} onChange={(e) => setFiltros({ ...filtros, cuenta_id: e.target.value })}>
            <option value="">Todas</option>
            {cat.data?.cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </label>
        <label className="filtro-buscar">Buscar<input placeholder="Descripción o lugar" value={filtros.texto} onChange={(e) => setFiltros({ ...filtros, texto: e.target.value })} /></label>
        <div className="fila filtro-acciones">
          {hayFiltros && <button className="btn-sec" onClick={() => setFiltros({ tipo: '', categoria_id: '', cuenta_id: '', texto: '' })}>Limpiar Filtros</button>}
          <button className="btn-sec" disabled={!movs.data?.length} onClick={() => exportarCSV(movs.data, `movimientos-${periodo === 'mes' ? mes : periodo === 'anio' ? anio : 'todo'}.csv`)}>⬇️ Exportar a Excel (CSV)</button>
        </div>
      </div>

      <p className="tenue periodo-actual">
        {periodo === 'mes' ? new Date(mes + '-15').toLocaleDateString('es-CO', { month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase()) : periodo === 'anio' ? `Año ${anio}` : 'Todo el Historial'}
        {movs.data && ` · ${movs.data.length} movimiento${movs.data.length === 1 ? '' : 's'}`}{hayFiltros && ' · Con filtros'}
      </p>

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
            <span className="mov-icono">{cat.data?.categorias.find((c) => c.id === m.categoria_id)?.icono || (m.tipo === 'transferencia' ? '🔁' : m.tipo === 'ingreso' ? '💰' : '💸')}</span>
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
                <td><span className="fila-mini"><BancoLogo banco={cat.data?.cuentas.find((c) => c.id === m.cuenta_id)?.banco} nombre={m.cuenta} size={20} />{m.cuenta}{m.cuenta_destino && ` → ${m.cuenta_destino}`}</span></td>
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
  const [m, setM] = useState({ ...inicial, cuenta_id: inicial.cuenta_id || cat.cuentas.find((c) => c.activa)?.id || '' })
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [guardando, setGuardando] = useState(false)
  const set = (k) => (e) => setM({ ...m, [k]: e.target.value })
  const cats = cat.categorias.filter((c) => c.tipo === m.tipo && (c.activa || String(c.id) === String(m.categoria_id)))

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
    if (m.tipo === 'transferencia' && !m.cuenta_destino_id) return setError('Seleccione la cuenta de destino.')
    if (!m.cuenta_id) return setError('Seleccione una cuenta.')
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
        <label>Monto (COP)<InputMonto className="input-monto" min={1} value={m.monto} onChange={set('monto')} onBlur={() => chequearTope(m.categoria_id, m.monto)} required autoFocus placeholder="0" /></label>
        <div className="campo">
          <span className="campo-titulo">{m.tipo === 'transferencia' ? 'Cuenta de Origen' : 'Cuenta'}</span>
          <div className="chips">
            {cat.cuentas.filter((c) => c.activa).map((c) => (
              <button type="button" key={c.id} className={'chip-opcion' + (String(m.cuenta_id) === String(c.id) ? ' activo' : '')} onClick={() => setM({ ...m, cuenta_id: c.id })}>
                <BancoLogo banco={c.banco} color={c.color} nombre={c.nombre} size={22} />{c.nombre}
              </button>
            ))}
          </div>
        </div>
        {m.tipo === 'transferencia' ? (
          <div className="campo">
            <span className="campo-titulo">Cuenta de Destino</span>
            <div className="chips">
              {cat.cuentas.filter((c) => c.activa && String(c.id) !== String(m.cuenta_id)).map((c) => (
                <button type="button" key={c.id} className={'chip-opcion' + (String(m.cuenta_destino_id) === String(c.id) ? ' activo' : '')} onClick={() => setM({ ...m, cuenta_destino_id: c.id })}>
                  <BancoLogo banco={c.banco} color={c.color} nombre={c.nombre} size={22} />{c.nombre}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="campo">
            <span className="campo-titulo">Categoría</span>
            <div className="chips chips-cat">
              {cats.map((c) => (
                <button type="button" key={c.id} className={'chip-opcion' + (String(m.categoria_id) === String(c.id) ? ' activo' : '')}
                  onClick={() => { const v = String(m.categoria_id) === String(c.id) ? '' : c.id; setM({ ...m, categoria_id: v }); chequearTope(v, m.monto) }}>
                  <span>{c.icono || '🏷️'}</span>{c.nombre}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="grid-2">
          <label>Fecha<input type="date" value={m.fecha} onChange={set('fecha')} required /></label>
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
