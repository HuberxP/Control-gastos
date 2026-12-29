import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getCatalogos, getMovimientos, exportarCSV } from '../lib/data'
import { BancoLogo } from '../lib/bancos'
import FormMovimiento from './FormMovimiento'
import { useAsync } from '../lib/useAsync'
import Cargando from '../lib/Cargando'
import Cifra from '../lib/Cifra'
import { money, fechaLarga, hoyCO, rangoMes } from '../lib/format'
import { TIPO_MOV, cap } from '../lib/etiquetas'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Download, Plus, SlidersHorizontal } from 'lucide-react'

const vacio = () => ({ tipo: 'egreso', fecha: hoyCO(), monto: '', cuenta_id: '', cuenta_destino_id: '', categoria_id: '', tercero_id: '', lugar: '', descripcion: '' })

const ICONO_TIPO = { transferencia: ArrowLeftRight, ingreso: ArrowDownLeft, egreso: ArrowUpRight }
const IconoTipo = ({ tipo }) => { const Icono = ICONO_TIPO[tipo] || ArrowUpRight; return <Icono size={18} aria-hidden="true" /> }

export default function Movimientos() {
  const [params, setParams] = useSearchParams()
  // Periodo: un mes, un año completo o todo el historial
  const [periodo, setPeriodo] = useState('mes')
  const [mes, setMes] = useState(hoyCO().slice(0, 7))
  const [anio, setAnio] = useState(hoyCO().slice(0, 4))
  const [filtros, setFiltros] = useState({ tipo: '', categoria_id: '', cuenta_id: '', texto: '' })
  const [editando, setEditando] = useState(null)
  const [verFiltros, setVerFiltros] = useState(false)
  // El plan de ahorro abre una transferencia ya llena: ?nuevo=1&tipo=transferencia&monto=…&cuenta_id=…&cuenta_destino_id=…
  useEffect(() => {
    if (!params.get('nuevo')) return
    const dados = ['tipo', 'monto', 'cuenta_id', 'cuenta_destino_id'].filter((k) => params.get(k)).map((k) => [k, params.get(k)])
    setEditando({ ...vacio(), ...Object.fromEntries(dados) })
  }, [params])

  const cat = useAsync(getCatalogos, [], 'catalogos')
  const [desde, hasta] =
    periodo === 'mes' && mes ? rangoMes(mes) : periodo === 'anio' ? [`${anio}-01-01`, `${anio}-12-31`] : [null, null]
  const movs = useAsync(() => getMovimientos({ desde, hasta, ...filtros }), [desde, hasta, JSON.stringify(filtros)], filtros.texto ? undefined : 'movimientos')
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
          <button className="btn-sec solo-movil" onClick={() => setVerFiltros(!verFiltros)}><SlidersHorizontal size={18} aria-hidden="true" /> Filtros</button>
          <button className="btn solo-escritorio" onClick={() => setEditando(vacio())}><Plus size={18} aria-hidden="true" /> Nuevo movimiento</button>
        </div>
      </header>

      <div className={'tarjeta filtros' + (verFiltros ? ' abierto' : '')}>
        <label>Periodo
          <select value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
            <option value="mes">Por mes</option><option value="anio">Por año</option><option value="todo">Todo el historial</option>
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
        <label className="filtro-buscar">Buscar<input placeholder="Descripción o persona" value={filtros.texto} onChange={(e) => setFiltros({ ...filtros, texto: e.target.value })} /></label>
        <div className="fila filtro-acciones">
          {hayFiltros && <button className="btn-sec" onClick={() => setFiltros({ tipo: '', categoria_id: '', cuenta_id: '', texto: '' })}>Limpiar filtros</button>}
          <button className="btn-sec" disabled={!movs.data?.length} onClick={() => exportarCSV(movs.data, `movimientos-${periodo === 'mes' ? mes : periodo === 'anio' ? anio : 'todo'}.csv`)}><Download size={18} aria-hidden="true" /> Exportar a Excel (CSV)</button>
        </div>
      </div>

      <p className="tenue periodo-actual">
        {periodo === 'mes' ? new Date(mes + '-15').toLocaleDateString('es-CO', { month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase()) : periodo === 'anio' ? `Año ${anio}` : 'Todo el historial'}
        {movs.data && ` · ${movs.data.length} movimiento${movs.data.length === 1 ? '' : 's'}`}{hayFiltros && ' · Con filtros'}
      </p>

      <div className="kpis kpis-4">
        <div className="tarjeta kpi"><span className="tenue">Ingresos</span><Cifra className="pos">{money(totales.ingreso)}</Cifra></div>
        <div className="tarjeta kpi"><span className="tenue">Egresos</span><Cifra className="neg">{money(totales.egreso)}</Cifra></div>
        <div className="tarjeta kpi" title="Ingresos menos egresos del periodo filtrado"><span className="tenue">Flujo del periodo</span><Cifra className={totales.ingreso - totales.egreso < 0 ? 'neg' : 'pos'}>{money(totales.ingreso - totales.egreso)}</Cifra></div>
        <div className="tarjeta kpi" title="Saldo inicial de cada cuenta más ingresos menos egresos"><span className="tenue">Saldo en cuentas</span><Cifra>{money((cat.data?.cuentas || []).filter((c) => c.activa).reduce((a, c) => a + Number(c.saldo || 0), 0))}</Cifra></div>
      </div>

      {movs.error && <p className="error">{movs.error}</p>}
      {!movs.data && movs.loading && <Cargando filas={6} />}
      {movs.data && <>
      <ul className={'tarjeta clara lista-movs solo-movil' + (movs.loading ? ' actualizando' : '')} aria-busy={movs.loading}>
        {!movs.loading && movs.data?.length === 0 && <li className="tenue">No hay movimientos para los filtros seleccionados.</li>}
        {movs.data?.map((m) => (
          <li key={m.id} onClick={() => setEditando({ ...vacio(), ...m })}>
            <span className="mov-icono">{cat.data?.categorias.find((c) => c.id === m.categoria_id)?.icono || <IconoTipo tipo={m.tipo} />}</span>
            <div className="mov-info">
              <b>{cap(m.descripcion || m.lugar) || (m.tipo === 'transferencia' ? 'Transferencia' : m.categoria || 'Movimiento')}</b>
              <small className="tenue">{fechaLarga(m.fecha)} · {m.tipo === 'transferencia' ? `${m.cuenta} → ${m.cuenta_destino}` : `${m.categoria || 'Sin categoría'} · ${m.cuenta}`}{m.deuda_id ? ' · Deuda' : ''}</small>
            </div>
            <span className={'mov-monto ' + (m.tipo === 'ingreso' ? 'pos' : m.tipo === 'egreso' ? 'neg' : '')}>{m.tipo === 'egreso' ? '−' : m.tipo === 'ingreso' ? '+' : ''}{money(m.monto)}</span>
          </li>
        ))}
      </ul>

      <div className={'tarjeta clara sin-padding solo-escritorio' + (movs.loading ? ' actualizando' : '')} aria-busy={movs.loading}>
        <table className="tabla">
          <thead><tr><th>Fecha</th><th>Detalle</th><th>Categoría</th><th>Cuenta</th><th className="der">Monto</th></tr></thead>
          <tbody>
            {!movs.loading && movs.data?.length === 0 && <tr><td colSpan={5} className="tenue">No hay movimientos para los filtros seleccionados.</td></tr>}
            {movs.data?.map((m) => (
              <tr key={m.id} onClick={() => setEditando({ ...vacio(), ...m })} className="clic">
                <td>{fechaLarga(m.fecha)}</td>
                <td>{cap(m.descripcion || m.lugar) || <span className="tenue">—</span>}{m.tercero && <span className="chip">{m.tercero}</span>}{m.deuda_id && <span className="chip">Deuda</span>}</td>
                <td>{m.tipo === 'transferencia' ? 'Transferencia' : m.categoria || <span className="tenue">Sin categoría</span>}</td>
                <td><span className="fila-mini"><BancoLogo banco={cat.data?.cuentas.find((c) => c.id === m.cuenta_id)?.banco} nombre={m.cuenta} size={20} />{m.cuenta}{m.cuenta_destino && ` → ${m.cuenta_destino}`}</span></td>
                <td className={'der ' + (m.tipo === 'ingreso' ? 'pos' : m.tipo === 'egreso' ? 'neg' : '')}>{m.tipo === 'egreso' ? '−' : m.tipo === 'ingreso' ? '+' : ''}{money(m.monto)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </>}

      {editando && cat.data && (
        <FormMovimiento inicial={editando} cat={cat.data} onClose={cerrar} onSaved={() => { cerrar(); movs.reload(); cat.reload() }} />
      )}
    </div>
  )
}
