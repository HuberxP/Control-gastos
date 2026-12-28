import { useState } from 'react'
import { Check, ChefHat, ChevronDown, CircleHelp, Plus, Star, Trash2 } from 'lucide-react'
import { agregarMercado, borrarReceta, elegirReceta, getDespensa, getPlan, getRecetas, guardarRecetas, marcarFavorita, pedirMercado } from '../../lib/data'
import { useAsync } from '../../lib/useAsync'
import { money, hoyCO } from '../../lib/format'
import { agotado, compararReceta, paraComprar, verCantidad } from '../../lib/mercado'
import { Permiso, usePreferencia } from './permiso'

const MODOS = {
  ahorro: ['Ahorro', 'Recetas económicas que aprovechan lo que ya tiene en casa.'],
  libre: ['Libre', 'Recetas normales y variadas, aunque falten más ingredientes.'],
}

export default function Recetas({ irA }) {
  const datos = useAsync(async () => { const [despensa, recetas] = await Promise.all([getDespensa(), getRecetas()]); return { despensa, recetas } })
  // Si Mi Plan falla, las recetas siguen funcionando sin el presupuesto.
  const plan = useAsync(() => getPlan().catch(() => null))
  const [modo, setModo] = usePreferencia('modo', 'ahorro')
  const [acepto, setAcepto] = usePreferencia('permiso', 'no')
  const [porciones, setPorciones] = usePreferencia('porciones', '2')
  const [antojo, setAntojo] = useState('')
  const [conPlan, setConPlan] = useState(false)
  const [filtro, setFiltro] = useState('todas')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [nuevas, setNuevas] = useState([]) // recetas ya pagadas que no se pudieron guardar

  if (datos.error) return <p className="error">{datos.error}</p>
  if (!datos.data) return <p>Cargando…</p>
  const { despensa, recetas } = datos.data
  const porDia = Number(plan.data?.comida?.por_dia) || 0
  const usaPlan = modo === 'ahorro' && conPlan && porDia > 0
  const vigentes = despensa.filter((p) => !agotado(p) && (!p.vence || p.vence >= hoyCO()))

  const pedir = async () => {
    setOcupado(true); setError(''); setNuevas([])
    try {
      const r = await pedirMercado({
        accion: 'recetas', modo, porciones, antojo, ...(usaPlan && { presupuesto_dia: porDia }),
        hay: vigentes.map(({ nombre, cantidad, unidad, vence }) => ({ nombre, cantidad, unidad, vence })),
        evitar: [...recetas].sort((a, b) => b.id - a.id).slice(0, 10).map((x) => x.nombre),
      })
      try { await guardarRecetas(modo, r.recetas); datos.reload() } catch (e) {
        setNuevas(r.recetas.map(({ nombre, ...d }, i) => ({ id: 'n' + i, modo, nombre, datos: d })))
        setError(`Estas recetas no se pudieron guardar: ${e.message}`)
      }
    } catch (e) { setError(e.message) }
    setOcupado(false)
  }

  const elegida = recetas.find((r) => r.elegida)
  const favoritas = recetas.filter((r) => r.favorita).length
  const visibles = [...nuevas, ...recetas].filter((r) => !r.elegida && (filtro === 'todas' || r.favorita))
  const cambiar = async (f) => { setError(''); try { await f() } catch (e) { setError(e.message) } await datos.reload() }
  const tarjeta = (r) => (
    <Receta key={r.id} r={r} despensa={despensa} irA={irA} onFavorita={() => cambiar(() => marcarFavorita(r.id, !r.favorita))}
      onElegir={() => cambiar(() => elegirReceta(r.elegida ? null : r.id))} onBorrar={() => cambiar(() => borrarReceta(r.id))} />
  )

  return (
    <>
      {elegida && <><h3 className="seccion-titulo"><ChefHat size={20} aria-hidden="true" /> Receta Elegida</h3>{tarjeta(elegida)}</>}
      <section className="tarjeta stack">
        <h3>Pedir Recetas</h3>
        <div className="segmentado azul">
          {Object.entries(MODOS).map(([id, [nombre]]) => <button key={id} className={modo === id ? 'activo' : ''} aria-pressed={modo === id} onClick={() => setModo(id)}>{nombre}</button>)}
        </div>
        <p className="tenue">{MODOS[modo][1]}</p>
        <div className="grid-2">
          <div className="campo"><span className="campo-titulo">Porciones</span>
            <div className="chips chips-cat">{['1', '2', '3', '4', '6'].map((n) => <button key={n} className={'chip-opcion' + (porciones === n ? ' activo' : '')} aria-pressed={porciones === n} onClick={() => setPorciones(n)}>{n}</button>)}</div>
          </div>
          <label>¿Algún Antojo? (Opcional)<input value={antojo} maxLength={200} onChange={(e) => setAntojo(e.target.value)} placeholder="Ej.: algo rápido, sin carne" /></label>
        </div>
        {modo === 'ahorro' && porDia > 0 && <label className="check"><input type="checkbox" checked={conPlan} onChange={(e) => setConPlan(e.target.checked)} /> Tener en cuenta los {money(porDia)} por día para comidas de Mi Plan.</label>}
        <Permiso acepto={acepto} setAcepto={setAcepto}>
          Se envía: los productos de la despensa con cantidad y vencimiento, las porciones, el antojo y los nombres de las últimas recetas{usaPlan ? ', y su presupuesto de comida por día' : ''}. Nada más de sus cuentas.
        </Permiso>
        {vigentes.length === 0
          ? <div><button className="btn-sec" onClick={() => irA('despensa')}>Primero Agregue Productos a la Despensa</button></div>
          : <div><button className="btn" onClick={pedir} disabled={acepto !== 'si' || ocupado}><ChefHat size={18} aria-hidden="true" /> {ocupado ? 'Pensando Recetas…' : 'Pedir 3 Recetas'}</button></div>}
      </section>
      {error && <p className="error">{error}</p>}
      {recetas.length + nuevas.length > 0 && (
        <div className="segmentado" role="group" aria-label="Recetas guardadas">
          {[['todas', 'Todas'], ['favoritas', `Favoritas (${favoritas})`]].map(([id, t]) => <button key={id} className={filtro === id ? 'activo' : ''} aria-pressed={filtro === id} onClick={() => setFiltro(id)}>{t}</button>)}
        </div>
      )}
      {filtro === 'favoritas' && favoritas === 0 && <section className="tarjeta vacio"><p>Aún no tiene favoritas. Abra una receta y toque Favorita para guardarla aquí.</p></section>}
      {visibles.map(tarjeta)}
    </>
  )
}

const ESTADOS = { hay: ['pos', Check, 'En casa'], revisar: ['naranja', CircleHelp, 'Hay, revise si alcanza'], falta: ['neg', Plus, 'Falta'] }

function Receta({ r, despensa, irA, onFavorita, onElegir, onBorrar }) {
  const [abierta, setAbierta] = useState(r.elegida === true)
  const [estado, setEstado] = useState('')
  const [error, setError] = useState('')
  const ingredientes = compararReceta(r.datos.ingredientes, despensa)
  const faltan = paraComprar(r, despensa)
  const guardada = typeof r.id === 'number'
  const agregar = async () => {
    setEstado('agregando'); setError('')
    try { await agregarMercado(faltan); setEstado('listo') } catch (e) { setError(e.message); setEstado('') }
  }
  return (
    <section className={'tarjeta receta' + (abierta ? ' abierta' : '')}>
      <button className="pago-cabeza" onClick={() => setAbierta(!abierta)} aria-expanded={abierta}>
        <span className="pago-titulo"><b>{r.nombre}{r.favorita && <Star size={15} className="naranja estrella" fill="currentColor" role="img" aria-label="Favorita" />}</b>
          <small className="tenue">{[r.datos.minutos && `${r.datos.minutos} min`, r.datos.porciones && `${r.datos.porciones} ${r.datos.porciones === 1 ? 'porción' : 'porciones'}`, MODOS[r.modo][0]].filter(Boolean).join(' · ')}</small>
          <small className={faltan.length ? 'naranja' : 'pos'}>{faltan.length === 0 ? 'Tiene todo en casa' : faltan.length === 1 ? 'Falta 1 ingrediente' : `Faltan ${faltan.length} ingredientes`}</small>
        </span>
        <ChevronDown className="flecha" size={20} aria-hidden="true" />
      </button>
      {abierta && (
        <div className="pago-detalle">
          {r.datos.descripcion && <p className="sin-margen">{r.datos.descripcion}</p>}
          <h4>Ingredientes</h4>
          <ul className="lista ingredientes">
            {ingredientes.map((i, n) => {
              const [tono, Icono, nota] = ESTADOS[i.estado]
              const parcial = i.estado === 'falta' && i.falta != null && Number(i.falta) < Number(i.cantidad)
              return <li key={n}><Icono size={18} className={tono} aria-hidden="true" /><span>{i.nombre}{i.cantidad != null && ` · ${verCantidad(i)}`}</span><small className={'al-final ' + tono}>{parcial ? `Faltan ${verCantidad({ cantidad: i.falta, unidad: i.unidad })}` : nota}</small></li>
            })}
          </ul>
          <h4>Preparación</h4>
          <ol className="preparacion">{r.datos.pasos.map((p, n) => <li key={n}>{p}</li>)}</ol>
          {r.datos.consejo && <p className="tenue sin-margen">{r.datos.consejo}</p>}
          {error && <p className="error">{error}</p>}
          <div className="fila-entre">
            {faltan.length === 0 ? null : estado === 'listo'
              ? <button className="btn-sec" onClick={() => irA('lista')}><Check size={18} aria-hidden="true" /> Agregado: Ver la Lista</button>
              : <button className="btn" onClick={agregar} disabled={estado === 'agregando'}><Plus size={18} aria-hidden="true" /> Agregar Faltantes a la Lista</button>}
          </div>
          {guardada && (
            <div className="fila fila-pareja">
              <button className="btn-sec" onClick={onElegir}><ChefHat size={18} aria-hidden="true" /> {r.elegida ? 'Terminar Receta' : 'Preparar Esta'}</button>
              <button className="btn-sec" onClick={onFavorita} aria-pressed={r.favorita}><Star size={18} fill={r.favorita ? 'currentColor' : 'none'} aria-hidden="true" /> {r.favorita ? 'Quitar Favorita' : 'Favorita'}</button>
            </div>
          )}
          {guardada && !r.favorita && !r.elegida && <button className="btn-link neg icono-texto" onClick={onBorrar}><Trash2 size={16} aria-hidden="true" /> Eliminar Receta</button>}
        </div>
      )}
    </section>
  )
}
