import { useEffect, useState } from 'react'
import { Check, ChefHat, ChevronDown, CircleHelp, Clock, History, Lightbulb, Plus, Star, Trash2 } from 'lucide-react'
import { agregarMercado, borrarReceta, cambiarReceta, elegirReceta, getDespensa, getHorario, getMercado, getPlan, getPreparadas, getRecetas, guardarRecetas, marcarFavorita, marcarPreparada, pedirMercado } from '../../lib/data'
import { useAsync } from '../../lib/useAsync'
import Cargando from '../../lib/Cargando'
import { money, horaCO, hoyCO } from '../../lib/format'
import { agotado, compararReceta, paraComprar, porAgregar, verCantidad } from '../../lib/mercado'
import { alcanzaTiempo, antesDelTurno, duracion, fraseSinTiempo, haceDias, marcarPaso, preparadaHace } from '../../lib/cocina'
import { hora12, sumarDias } from '../../lib/horario'
import Charla from './Charla'
import { Permiso, usePreferencia } from './permiso'

const MODOS = {
  ahorro: ['Ahorro', 'Recetas económicas que aprovechan lo que ya tiene en casa.'],
  libre: ['Libre', 'Recetas normales y variadas, aunque falten más ingredientes.'],
}

export default function Recetas({ irA }) {
  const datos = useAsync(async () => {
    const hoy = hoyCO()
    // Sin horario o sin historial se puede cocinar igual: solo faltan esos avisos.
    const [despensa, recetas, lista, preparadas, horario] = await Promise.all([getDespensa(), getRecetas(), getMercado(),
      getPreparadas(sumarDias(hoy, -60)).catch(() => []), getHorario(sumarDias(hoy, -1), sumarDias(hoy, 1)).catch(() => [])])
    return { despensa, recetas, lista, preparadas, horario }
  })
  // Si Mi Plan falla, las recetas siguen funcionando sin el presupuesto.
  const plan = useAsync(() => getPlan().catch(() => null))
  const [modo, setModo] = usePreferencia('modo', 'ahorro')
  const [acepto, setAcepto] = usePreferencia('permiso_cocina', 'no') // aparte del de precios: aquí se envían más datos
  const [porciones, setPorciones] = usePreferencia('porciones', '2')
  const [antojo, setAntojo] = useState('')
  const [conPlan, setConPlan] = useState(false)
  const [filtro, setFiltro] = useState('todas')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [nuevas, setNuevas] = useState([]) // recetas ya pagadas que no se pudieron guardar
  const [semilla] = useState(() => Math.floor(Math.random() * 1000)) // para que las frases cambien en cada visita

  // Lo que se eligió o avanzó con Alexa aparece al volver a la app.
  const { reload } = datos
  useEffect(() => {
    const alVolver = () => { if (document.visibilityState === 'visible') reload() }
    document.addEventListener('visibilitychange', alVolver)
    return () => document.removeEventListener('visibilitychange', alVolver)
  }, [reload])

  if (datos.error) return <p className="error">{datos.error}</p>
  if (!datos.data) return <Cargando filas={5} />
  const { despensa, recetas, lista, preparadas, horario } = datos.data
  const hoy = hoyCO()
  const turno = antesDelTurno(horario, hoy, horaCO())
  const porDia = Number(plan.data?.comida?.por_dia) || 0
  const usaPlan = modo === 'ahorro' && conPlan && porDia > 0
  const vigentes = despensa.filter((p) => !agotado(p) && (!p.vence || p.vence >= hoy))
  const hay = vigentes.map(({ nombre, cantidad, unidad, vence }) => ({ nombre, cantidad, unidad, vence }))

  const pedir = async () => {
    setOcupado(true); setError(''); setMensaje(''); setNuevas([])
    try {
      const r = await pedirMercado({
        accion: 'recetas', modo, porciones, antojo, ...(usaPlan && { presupuesto_dia: porDia }),
        hay, ...(turno && { minutos_libres: turno.libres }),
        preparadas: preparadas.filter((p) => p.fecha >= sumarDias(hoy, -7)).slice(0, 10).map(({ nombre, fecha }) => ({ nombre, fecha })),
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
  // Lo preparado hoy o ayer sigue a la vista, pero después de las demás.
  const reciente = (r) => { const n = preparadaHace(r.nombre, preparadas, hoy); return n !== null && n <= 1 }
  const visibles = [...nuevas, ...recetas].filter((r) => !r.elegida && (filtro === 'todas' || r.favorita)).sort((a, b) => reciente(a) - reciente(b))
  const cambiar = async (f) => { setError(''); setMensaje(''); try { setMensaje((await f()) || '') } catch (e) { setError(e.message) } await datos.reload() }
  // Al elegirla, lo que falta pasa solo a la lista de compras, igual que con Alexa.
  const elegir = async (r) => {
    await elegirReceta(r.id)
    const items = porAgregar(r, despensa, lista)
    if (items.length) await agregarMercado(items)
    window.scrollTo({ top: 0, behavior: 'smooth' })
    return items.length ? `Se agregó a la lista de compras: ${items.map((i) => i.nombre).join(', ')}.` : ''
  }
  const permiso = (
    <Permiso acepto={acepto} setAcepto={setAcepto}>
      Al pedir recetas se envían: los productos de la despensa con cantidad y vencimiento, las porciones, lo que quiere comer, las últimas recetas y las preparadas esta semana{turno ? ', los minutos libres antes de su turno' : ''}{usaPlan ? ' y su presupuesto de comida por día' : ''}. En la charla: la receta, sus mensajes y la despensa. Nada más de sus cuentas.
    </Permiso>
  )
  const tarjeta = (r, n = 0) => (
    <Receta key={r.id} r={r} despensa={despensa} lista={lista} irA={irA} turno={turno} frase={semilla + n} hace={preparadaHace(r.nombre, preparadas, hoy)}
      charla={r.elegida && <Charla r={r} hay={hay} puede={acepto === 'si'} permiso={acepto !== 'si' && permiso} onCambio={datos.reload} />}
      onAgregar={() => cambiar(() => agregarMercado(porAgregar(r, despensa, lista)))} onFavorita={() => cambiar(() => marcarFavorita(r.id, !r.favorita))}
      onElegir={() => cambiar(() => elegir(r))} onQuitar={() => cambiar(() => elegirReceta(null))}
      onPreparada={() => cambiar(async () => { await marcarPreparada(r.id); return `${r.nombre} quedó en su historial. ¡Buen provecho!` })} onBorrar={() => cambiar(() => borrarReceta(r.id))} />
  )

  return (
    <>
      {error && <p className="error">{error}</p>}
      {mensaje && <p className="aviso-suave" role="status">{mensaje}</p>}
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
          <label>¿Qué Quiere Comer? (Opcional)<input value={antojo} maxLength={200} onChange={(e) => setAntojo(e.target.value)} placeholder="Ej.: lasaña, algo rápido, sin carne" /></label>
        </div>
        {modo === 'ahorro' && porDia > 0 && <label className="check"><input type="checkbox" checked={conPlan} onChange={(e) => setConPlan(e.target.checked)} /> Tener en cuenta los {money(porDia)} por día para comidas de Mi Plan.</label>}
        {turno && <p className="icono-texto sin-margen"><Clock size={17} aria-hidden="true" /> Entra a las {hora12(turno.entrada)}: quedan {duracion(turno.libres)}.</p>}
        {permiso}
        {vigentes.length === 0 && !antojo.trim()
          ? <div><button className="btn-sec" onClick={() => irA('despensa')}>Agregue Productos a la Despensa</button><small className="tenue"> O escriba arriba qué quiere comer.</small></div>
          : <div><button className="btn" onClick={pedir} disabled={acepto !== 'si' || ocupado}><ChefHat size={18} aria-hidden="true" /> {ocupado ? 'Pensando Recetas…' : 'Pedir 3 Recetas'}</button></div>}
      </section>
      {recetas.length + nuevas.length > 0 && (
        <div className="segmentado" role="group" aria-label="Recetas guardadas">
          {[['todas', 'Todas'], ['favoritas', `Favoritas (${favoritas})`]].map(([id, t]) => <button key={id} className={filtro === id ? 'activo' : ''} aria-pressed={filtro === id} onClick={() => setFiltro(id)}>{t}</button>)}
        </div>
      )}
      {filtro === 'favoritas' && favoritas === 0 && <section className="tarjeta vacio"><p>Aún no tiene favoritas. Abra una receta y toque Favorita para guardarla aquí.</p></section>}
      {visibles.map((r, n) => tarjeta(r, n + 1))}
    </>
  )
}

const ESTADOS = { hay: ['pos', Check, 'En casa'], revisar: ['naranja', CircleHelp, 'Hay, revise si alcanza'], falta: ['neg', Plus, 'Falta'] }

const nombres = (items) => items.map((i) => i.nombre).join(', ')

function Receta({ r, despensa, lista, irA, turno, frase, hace, charla, onAgregar, onFavorita, onElegir, onQuitar, onPreparada, onBorrar }) {
  const [abierta, setAbierta] = useState(r.elegida === true)
  const [ocupada, setOcupada] = useState(false)
  const [marcas, setMarcas] = useState(null) // se ven al instante mientras se guardan
  const [error, setError] = useState('')
  const ingredientes = compararReceta(r.datos.ingredientes, despensa)
  const faltan = paraComprar(r, despensa)
  const revisar = ingredientes.filter((i) => i.estado === 'revisar')
  const sinPedir = porAgregar(r, despensa, lista)
  const guardada = typeof r.id === 'number'
  const { hechos, paso } = marcas ?? { hechos: r.hechos || [], paso: r.paso }
  const pasos = r.datos.pasos
  const alcanza = alcanzaTiempo(r.datos.minutos, turno)
  const hacer = (f) => async () => { setOcupada(true); await f(); setOcupada(false) }
  const marcar = async (n, hecho) => {
    const antes = marcas ?? { hechos, paso }
    const nuevas = marcarPaso({ datos: r.datos, hechos }, n, hecho)
    setMarcas(nuevas); setError('')
    try { await cambiarReceta(r.id, nuevas) } catch (e) { setMarcas(antes); setError(`El paso no se guardó: ${e.message}`) }
  }
  // Al recargar mandan los datos guardados: pudo avanzar con Alexa.
  useEffect(() => setMarcas(null), [r])

  return (
    <section className={'tarjeta clara receta' + (abierta ? ' abierta' : '') + (r.elegida ? ' elegida' : '')}>
      <button className="pago-cabeza" onClick={() => setAbierta(!abierta)} aria-expanded={abierta}>
        <span className="pago-titulo"><b>{r.nombre}{r.favorita && <Star size={15} className="naranja estrella" fill="currentColor" role="img" aria-label="Favorita" />}</b>
          <small className="tenue">{[r.datos.minutos && `${r.datos.minutos} min`, r.datos.porciones && `${r.datos.porciones} ${r.datos.porciones === 1 ? 'porción' : 'porciones'}`, MODOS[r.modo][0]].filter(Boolean).join(' · ')}</small>
          <small className={faltan.length ? 'naranja' : 'pos'}>{faltan.length ? `Falta: ${nombres(faltan)}` : 'Tiene todo en casa'}</small>
          {revisar.length > 0 && <small className="tenue">Revise si alcanza: {nombres(revisar)}</small>}
          {hace !== null && <small className="nota-receta naranja"><History size={14} aria-hidden="true" /> {hace <= 1 ? `Se puede hacer, pero ya la preparó ${haceDias(hace)}` : `La preparó ${haceDias(hace)}`}</small>}
          {alcanza === true && <small className="nota-receta pos"><Clock size={14} aria-hidden="true" /> Le da tiempo antes del turno</small>}
          {alcanza === false && <small className="nota-receta neg"><Clock size={14} aria-hidden="true" /> {fraseSinTiempo(r.datos.minutos, turno, frase)}</small>}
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
          {faltan.length > 0 && (sinPedir.length === 0
            ? <div><button className="btn-sec" onClick={() => irA('lista')}><Check size={18} aria-hidden="true" /> Ya Está en la Lista: Ver</button></div>
            : <div><button className="btn-sec" onClick={hacer(onAgregar)} disabled={ocupada}><Plus size={18} aria-hidden="true" /> Agregar Faltantes a la Lista</button></div>)}
          <h4>Preparación{r.elegida && ` · ${hechos.length} de ${pasos.length}`}</h4>
          {r.elegida
            ? <ol className="pasos-marcar">{pasos.map((p, n) => (
              <li key={n} className={hechos.includes(n + 1) ? 'hecho' : paso === n + 1 ? 'actual' : ''}>
                <label className="check"><input type="checkbox" checked={hechos.includes(n + 1)} onChange={(e) => marcar(n + 1, e.target.checked)} /><span><b>{n + 1}.</b> {p}</span></label>
              </li>))}</ol>
            : <ol className="preparacion">{pasos.map((p, n) => <li key={n}>{p}</li>)}</ol>}
          {r.datos.consejo && <p className="consejo"><Lightbulb size={18} aria-hidden="true" /><span>{r.datos.consejo}</span></p>}
          {charla}
          {error && <p className="error">{error}</p>}
          {guardada && (
            <div className="fila fila-pareja">
              <button className="btn" onClick={hacer(r.elegida ? onPreparada : onElegir)} disabled={ocupada}>{r.elegida ? <Check size={18} aria-hidden="true" /> : <ChefHat size={18} aria-hidden="true" />} {r.elegida ? 'Ya la Preparé' : 'Preparar Esta'}</button>
              <button className="btn-sec" onClick={onFavorita} aria-pressed={r.favorita}><Star size={18} fill={r.favorita ? 'currentColor' : 'none'} aria-hidden="true" /> {r.favorita ? 'Quitar Favorita' : 'Favorita'}</button>
            </div>
          )}
          {r.elegida && <button className="btn-link" onClick={hacer(onQuitar)} disabled={ocupada}>No la Voy a Preparar</button>}
          {guardada && !r.favorita && !r.elegida && <button className="btn-link neg icono-texto" onClick={onBorrar}><Trash2 size={16} aria-hidden="true" /> Eliminar Receta</button>}
        </div>
      )}
    </section>
  )
}
