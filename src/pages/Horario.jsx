import { useState } from 'react'
import { agregarHorario, getHorario, guardarHorario, borrarHorario } from '../lib/data'
import { useAsync } from '../lib/useAsync'
import Cargando from '../lib/Cargando'
import { BotonGuardar } from '../lib/guardar'
import { hoyCO } from '../lib/format'
import { diaIso, esFestivo, horaLocal, horas } from '../lib/laboral'
import { armarSemana, corregirTurno, cruzaMedianoche, hora12, lunesDe, minutosTurno, moverHorario, proximoDescanso, proximoTurno, semanaDe, sumarDias, turnoSospechoso } from '../lib/horario'
import { HISTORIA, agrupar, findesConocidos, predecir, sabadoDe, tipoFinde } from '../lib/ciclo'
import CampoHora from '../lib/CampoHora'
import { CalendarClock, CalendarRange, ChevronLeft, ChevronRight, CircleCheck, Clock, Coffee, Copy, Moon, Plus, Repeat, Sparkles, Trash2, TriangleAlert } from 'lucide-react'
import Acciones from '../lib/Acciones'
import AvisoTurno from '../lib/AvisoTurno'

// Mi Horario: planear los turnos por semana, por bloques (varios días con el mismo turno) o tocando un día.
// El descanso se guarda como un día `libre`; un día sin registro es "sin definir", no descanso (Alexa lee lo mismo).
// Es lo planeado; las horas realmente trabajadas siguen en Jornada (marcaciones).
const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const DIAS_LARGOS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
const cuando = (f, hoy) => (f === hoy ? 'Hoy' : f === sumarDias(hoy, 1) ? 'Mañana' : `${DIAS_LARGOS[diaIso(f) - 1]} ${corta(f)}`)
const corta = (f) => new Date(f + 'T12:00:00Z').toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' })

export default function Horario() {
  const hoy = hoyCO()
  const [lunes, setLunes] = useState(lunesDe(hoy))
  const semana = semanaDe(lunes)
  const plan = useAsync(() => getHorario(semana[0], semana[6]), [lunes], 'horario')
  const cerca = useAsync(() => getHorario(sumarDias(hoy, -1), sumarDias(hoy, 14)), [hoy], 'horario-cerca')
  const [editando, setEditando] = useState(null)
  const [bloques, setBloques] = useState(false)
  const [repetir, setRepetir] = useState(false)
  const [prediciendo, setPrediciendo] = useState(false)
  const [aviso, setAviso] = useState('')
  const [borrados, setBorrados] = useState(null) // días quitados al limpiar una semana, para poder deshacer
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const porFecha = Object.fromEntries((plan.data || []).map((d) => [d.fecha, d]))
  const total = (plan.data || []).reduce((s, d) => s + minutosTurno(d), 0)
  const descansos = semana.filter((f) => porFecha[f]?.libre)
  const vacios = semana.filter((f) => !porFecha[f])
  const actual = lunes === lunesDe(hoy)
  const proximo = proximoTurno(cerca.data || [], hoy, horaLocal(Date.now()))
  const descanso = proximoDescanso(cerca.data || [], hoy)

  const listo = (texto) => { setBorrados(null); setAviso(texto); setError(''); plan.reload(); cerca.reload() }
  const ir = (n) => { setLunes(sumarDias(lunes, n * 7)); setBorrados(null); setAviso(''); setError('') }
  const copiarAnterior = async () => {
    setOcupado(true); setAviso(''); setError('')
    try {
      const previa = await getHorario(sumarDias(lunes, -7), sumarDias(lunes, -1))
      if (!previa.length) throw new Error('La semana anterior no tiene horario.')
      if (plan.data?.length && !window.confirm('Esta semana ya tiene horario. ¿Desea reemplazarlo con el de la semana anterior?')) return
      await guardarHorario(moverHorario(previa, 7))
      listo('Horario copiado de la semana anterior.')
    } catch (e) { setError(e.message) } finally { setOcupado(false) }
  }
  const limpiarSemana = async () => {
    const dias = plan.data
    if (!window.confirm(`¿Desea quitar el horario de la semana del ${corta(semana[0])} al ${corta(semana[6])}? Los turnos marcados en Jornada no cambian.`)) return
    setOcupado(true); setAviso(''); setError('')
    try {
      await borrarHorario(dias.map((d) => d.fecha))
      listo('Horario de la semana eliminado.')
      setBorrados(dias)
    } catch (e) { setError(e.message) } finally { setOcupado(false) }
  }
  const deshacer = async () => {
    setOcupado(true); setError('')
    try {
      await agregarHorario(borrados)
      listo('Horario de la semana recuperado.')
    } catch (e) { setError(e.message) } finally { setOcupado(false) }
  }
  const descansarVacios = async () => {
    setOcupado(true); setAviso(''); setError('')
    try {
      await guardarHorario(armarSemana(semana, [], plan.data, true))
      listo(vacios.length === 1 ? 'Día marcado como descanso.' : `${vacios.length} días marcados como descanso.`)
    } catch (e) { setError(e.message) } finally { setOcupado(false) }
  }

  return (
    <div className="pagina jornada">
      <div className="titulo-fila"><h2>Mi horario</h2></div>

      <section className="tarjeta proximo-turno">
        <span className="accion-icono azul"><CalendarClock size={22} aria-hidden="true" /></span>
        <div>
        <span className="tenue">Próximo turno</span>
        {cerca.loading ? <b>Cargando…</b> : proximo
          ? <><b>{cuando(proximo.fecha, hoy)}</b>
            <span>Entra a las <b>{hora12(proximo.entrada)}</b> y sale a las <b>{hora12(proximo.salida)}</b></span></>
          : <span>No hay turnos programados en los próximos días.</span>}
        {descanso && <span className="icono-texto pos"><Coffee size={16} aria-hidden="true" /> Próximo descanso: {cuando(descanso.fecha, hoy)}</span>}
        </div>
      </section>

      <section className="tarjeta clara periodo">
        <div className="periodo-mes">
          <button className="btn-sec" onClick={() => ir(-1)} aria-label="Semana anterior"><ChevronLeft size={18} aria-hidden="true" /></button>
          <div className="semana-titulo"><b>{actual ? 'Esta semana' : `Semana del ${corta(semana[0])}`}</b><small className="tenue">{corta(semana[0])} – {corta(semana[6])}</small></div>
          <button className="btn-sec" onClick={() => ir(1)} aria-label="Semana siguiente"><ChevronRight size={18} aria-hidden="true" /></button>
        </div>
        {!actual && <button className="enlace" onClick={() => { setLunes(lunesDe(hoy)); setBorrados(null); setAviso('') }}>Volver a esta semana</button>}

        {plan.loading ? <Cargando filas={7} /> : plan.error ? <p className="error">{plan.error}</p> : (
          <>
            <ul className="lista-horario">
              {semana.map((f) => {
                const d = porFecha[f]
                return (
                  <li key={f}>
                    <button className={'dia-horario' + (f === hoy ? ' hoy' : '') + (d ? (d.libre ? ' libre' : turnoSospechoso(d) ? ' revisar' : ' trabajo') : '')} onClick={() => { setAviso(''); setEditando(f) }}>
                      <span className="dia-nombre"><b>{DIAS_LARGOS[diaIso(f) - 1]}{f === hoy && <span className="etiqueta-hoy">Hoy</span>}</b><small className="tenue">{corta(f)}{esFestivo(f) && ' · Festivo'}</small></span>
                      <span className="dia-hora">
                        {!d ? <span className="tenue icono-texto"><Plus size={16} aria-hidden="true" /> Agregar</span> : d.libre ? 'Descanso'
                          : <>{hora12(d.entrada)} – {hora12(d.salida)}<small className="tenue">{horas(minutosTurno(d))}{cruzaMedianoche(d) && ' · Termina al día siguiente'}</small>
                            {turnoSospechoso(d) && <small className="naranja icono-texto"><TriangleAlert size={14} aria-hidden="true" /> Revise la hora</small>}</>}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <div className="fila-entre"><span className="tenue">Total de la semana</span><b>{horas(total)}</b></div>
            {descansos.length > 0 && <div className="fila-entre"><span className="tenue">{descansos.length === 1 ? 'Día de descanso' : 'Días de descanso'}</span><b className="pos">{descansos.map((f) => DIAS_LARGOS[diaIso(f) - 1]).join(', ')}</b></div>}
            {vacios.length > 0 && vacios.length < 7 && (
              <div className="fila-entre"><span className="tenue">{vacios.length === 1 ? '1 día sin definir' : `${vacios.length} días sin definir`}</span>
                <button className="enlace" disabled={ocupado} onClick={descansarVacios}>Marcar como descanso</button></div>
            )}
          </>
        )}
        <Acciones items={[
          { icono: CalendarRange, texto: 'Agregar por bloques', color: 'verde', onClick: () => { setAviso(''); setBloques(true) }, disabled: !plan.data },
          { icono: Copy, texto: 'Copiar semana anterior', color: 'azul', onClick: copiarAnterior, disabled: ocupado || plan.loading },
          { icono: Repeat, texto: 'Repetir esta semana', color: 'violeta', onClick: () => { setAviso(''); setRepetir(true) }, disabled: !plan.data?.length },
          { icono: Sparkles, texto: 'Predecir turnos', color: 'verde', onClick: () => { setAviso(''); setPrediciendo(true) } },
        ]} />
        {plan.data?.length > 0 && <button type="button" className="btn-sec limpiar-semana" disabled={ocupado || plan.loading} onClick={limpiarSemana}><Trash2 size={18} aria-hidden="true" /> Limpiar semana</button>}
        {aviso && <div className="fila-entre"><p className="pos icono-texto"><CircleCheck size={18} aria-hidden="true" /> {aviso}</p>{borrados && <button type="button" className="enlace" disabled={ocupado} onClick={deshacer}>Deshacer</button>}</div>}
        {error && <p className="error">{error}</p>}
      </section>

      {editando && <FormDia fecha={editando} semana={semana} porFecha={porFecha} onClose={() => setEditando(null)} onSaved={(t) => { setEditando(null); listo(t) }} />}
      {bloques && <FormBloques semana={semana} guardados={plan.data} onClose={() => setBloques(false)} onSaved={(t) => { setBloques(false); listo(t) }} />}
      {prediciendo && <FormPredecir hoy={hoy} onClose={() => setPrediciendo(false)} onSaved={(t) => { setPrediciendo(false); listo(t) }} />}
      {repetir && <FormRepetir filas={plan.data} lunes={lunes} onClose={() => setRepetir(false)} onSaved={(t) => { setRepetir(false); listo(t) }} />}
    </div>
  )
}

const horasDe = (d) => ({ entrada: d?.entrada.slice(0, 5) ?? '06:00', salida: d?.salida.slice(0, 5) ?? '14:00' })

// Entrada y salida de un turno: { entrada, salida, elegida }.
// La salida se acomoda sola (AM/PM) mientras el usuario no la haya elegido: 10 p. m. a 6 es 6 a. m.
function HorasTurno({ turno, onChange }) {
  const { entrada, salida, elegida } = turno
  const ajustar = (e, s) => onChange({ entrada: e, elegida, salida: corregirTurno({ entrada: e, salida: s }).find((o) => o.campo === 'salida')?.salida ?? s })
  const cambiarEntrada = (h) => (elegida ? onChange({ ...turno, entrada: h }) : ajustar(h, salida))
  const cambiarSalida = (h, campo) => (campo === 'ampm' || elegida ? onChange({ entrada, salida: h, elegida: true }) : ajustar(entrada, h))
  return (
    <>
      <CampoHora etiqueta="Entrada" valor={entrada} onChange={cambiarEntrada} />
      <CampoHora etiqueta="Salida" valor={salida} onChange={cambiarSalida} />
      {entrada !== salida && <p className="duracion">{cruzaMedianoche(turno) ? <Moon size={18} aria-hidden="true" /> : <Clock size={18} aria-hidden="true" />}<span><b>{horas(minutosTurno(turno))}</b> de turno{cruzaMedianoche(turno) && ', termina al día siguiente'}</span></p>}
      <AvisoTurno entrada={entrada} salida={salida} onCorregir={(o) => onChange({ entrada: o.entrada, salida: o.salida, elegida: true })} />
    </>
  )
}

// Semana por bloques: cada bloque es un turno y los días en que aplica. Un día está en un solo bloque.
function FormBloques({ semana, guardados, onClose, onSaved }) {
  const nuevo = (id, base) => ({ id, dias: [], ...horasDe(base), elegida: false })
  const [bloques, setBloques] = useState(() => [nuevo(1, guardados.filter((d) => !d.libre).at(-1))])
  const [descansar, setDescansar] = useState(true)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const cambios = armarSemana(semana, bloques, guardados, descansar)
  const usados = bloques.flatMap((b) => b.dias)
  const editar = (fn) => { setError(''); setBloques(fn) }
  const cambiar = (id, x) => editar((bs) => bs.map((b) => (b.id === id ? { ...b, ...x } : b)))
  // Tocar un día que está en otro bloque lo pasa a este.
  const alternar = (id, f) => editar((bs) => bs.map((b) => ({ ...b, dias: b.id === id && !b.dias.includes(f) ? [...b.dias, f] : b.dias.filter((y) => y !== f) })))
  const guardar = async (e) => {
    e.preventDefault()
    const sinDias = bloques.findIndex((b) => !b.dias.length)
    if (sinDias >= 0) return setError(bloques.length === 1 ? 'Elija los días del turno.' : `Elija los días del bloque ${sinDias + 1} o quítelo.`)
    if (bloques.some((b) => b.entrada === b.salida)) return setError('La entrada y la salida no pueden ser la misma hora.')
    setError(''); setOcupado(true)
    try { await guardarHorario(cambios); onSaved('Horario de la semana guardado.') } catch (err) { setError(err.message); setOcupado(false) }
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal form-dia" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <div><h3>Agregar por bloques</h3><small className="tenue">Semana del {corta(semana[0])} al {corta(semana[6])}</small></div>
        {bloques.map((b, n) => (
          <fieldset key={b.id} className="bloque">
            <legend>Bloque {n + 1}</legend>
            {bloques.length > 1 && <button type="button" className="btn-icono bloque-quitar" onClick={() => editar((bs) => bs.filter((x) => x.id !== b.id))} aria-label={`Quitar bloque ${n + 1}`}><Trash2 size={16} aria-hidden="true" /></button>}
            <div className="dias-aplicar" role="group" aria-label="Días del bloque">
              {semana.map((f, i) => {
                const mio = b.dias.includes(f)
                return <button key={f} type="button" className={mio ? 'activo' : usados.includes(f) ? 'en-otro' : ''} aria-pressed={mio} aria-label={DIAS_LARGOS[i] + (!mio && usados.includes(f) ? ' (en otro bloque)' : '')} onClick={() => alternar(b.id, f)}>{DIAS[i]}</button>
              })}
            </div>
            <HorasTurno turno={b} onChange={(t) => cambiar(b.id, t)} />
          </fieldset>
        ))}
        {bloques.length < 7 && usados.length < 7 && (
          <button type="button" className="btn-sec" onClick={() => editar((bs) => [...bs, nuevo(Math.max(...bs.map((b) => b.id)) + 1, bs.at(-1))])}><Plus size={18} aria-hidden="true" /> Agregar otro bloque</button>
        )}
        <label className="check"><input type="checkbox" checked={descansar} onChange={(e) => setDescansar(e.target.checked)} /> Los días que queden vacíos son descanso</label>
        <div className="campo">
          <span className="campo-titulo">Así queda la semana</span>
          <ul className="vista-semana">
            {semana.map((f, i) => {
              const antes = guardados.find((d) => d.fecha === f)
              const d = cambios.find((x) => x.fecha === f) ?? antes
              return <li key={f}><span>{DIAS_LARGOS[i]}{antes && usados.includes(f) && <small className="naranja"> · Se reemplaza</small>}</span>
                <span className={!d ? 'tenue' : d.libre ? 'pos' : ''}>{!d ? 'Sin definir' : d.libre ? 'Descanso' : `${hora12(d.entrada)} – ${hora12(d.salida)}`}</span></li>
            })}
          </ul>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="fila-fin"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><BotonGuardar ocupado={ocupado}>Guardar</BotonGuardar></div>
      </form>
    </div>
  )
}

function FormDia({ fecha, semana, porFecha, onClose, onSaved }) {
  const actual = porFecha[fecha]
  // Un día nuevo empieza con las horas del último turno puesto en la semana, que suele ser el mismo.
  const base = actual && !actual.libre ? actual : Object.values(porFecha).filter((d) => !d.libre).at(-1)
  const [libre, setLibre] = useState(!!actual?.libre)
  const [turno, setTurno] = useState({ ...horasDe(base), elegida: !!actual && !actual.libre })
  const { entrada, salida } = turno
  const [dias, setDias] = useState([fecha])
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const alternar = (f) => setDias((x) => (x.includes(f) ? x.filter((y) => y !== f) : [...x, f]))
  const hacer = async (accion, texto) => {
    setError(''); setOcupado(true)
    try { await accion(); onSaved(texto) } catch (e) { setError(e.message); setOcupado(false) }
  }
  const guardar = (e) => {
    e.preventDefault()
    if (!libre && entrada === salida) return setError('La entrada y la salida no pueden ser la misma hora.')
    hacer(() => guardarHorario(dias.map((f) => ({ fecha: f, libre, entrada: libre ? null : entrada, salida: libre ? null : salida }))),
      dias.length > 1 ? `Horario guardado en ${dias.length} días.` : 'Horario guardado.')
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal form-dia" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>{DIAS_LARGOS[diaIso(fecha) - 1]} {corta(fecha)}</h3>
        <div className="segmentado azul">
          <button type="button" className={libre ? '' : 'activo'} aria-pressed={!libre} onClick={() => setLibre(false)}>Trabajo</button>
          <button type="button" className={libre ? 'activo' : ''} aria-pressed={libre} onClick={() => setLibre(true)}>Descanso</button>
        </div>
        {!libre && <HorasTurno turno={turno} onChange={setTurno} />}
        <div className="campo">
          <span className="campo-titulo">Aplicar a</span>
          <div className="dias-aplicar">
            {semana.map((f, i) => (
              <button key={f} type="button" className={dias.includes(f) ? 'activo' : ''} aria-pressed={dias.includes(f)} disabled={f === fecha} onClick={() => alternar(f)}>{DIAS[i]}</button>
            ))}
          </div>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="fila-fin">
          {actual && <button type="button" className="btn-peligro" disabled={ocupado} onClick={() => hacer(() => borrarHorario([fecha]), 'Día eliminado del horario.')}>Quitar</button>}
          <button type="button" className="btn-sec" onClick={onClose}>Cancelar</button>
          <BotonGuardar ocupado={ocupado}>Guardar</BotonGuardar>
        </div>
      </form>
    </div>
  )
}

function FormRepetir({ filas, lunes, onClose, onSaved }) {
  const [n, setN] = useState(4)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const guardar = async (e) => {
    e.preventDefault(); setError(''); setOcupado(true)
    try {
      await guardarHorario(Array.from({ length: n }, (_, i) => moverHorario(filas, 7 * (i + 1))).flat())
      onSaved(`Horario repetido en ${n === 1 ? 'la próxima semana' : `las próximas ${n} semanas`}.`)
    } catch (err) { setError(err.message); setOcupado(false) }
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>Repetir esta semana</h3>
        <label>Cuántas semanas
          <select value={n} onChange={(e) => setN(Number(e.target.value))}>{[1, 2, 3, 4, 8, 12].map((x) => <option key={x} value={x}>{x === 1 ? 'La próxima semana' : `Las próximas ${x} semanas`}</option>)}</select>
        </label>
        <p className="tenue">Hasta el {corta(sumarDias(lunes, 7 * n + 6))}. Si alguno de esos días ya tiene horario, se reemplaza.</p>
        {error && <p className="error">{error}</p>}
        <div className="fila-fin"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><BotonGuardar ocupado={ocupado}>Repetir</BotonGuardar></div>
      </form>
    </div>
  )
}

const FINDES = [['descanso', 'Descanso'], ['dia', '12 h de día'], ['noche', '12 h de noche']]
const diaCorto = (f, conMes = true) => `${DIAS[diaIso(f) - 1]} ${conMes ? corta(f).replace(' de ', ' ') : Number(f.slice(8))}`
const tramo = (g) => (g.desde === g.hasta ? diaCorto(g.desde) : `${diaCorto(g.desde, g.desde.slice(0, 7) !== g.hasta.slice(0, 7))} – ${diaCorto(g.hasta)}`)

// Muestra los turnos previstos según el ciclo y, si el usuario lo decide, guarda los días que aún no tienen horario.
function FormPredecir({ hoy, onClose, onSaved }) {
  const datos = useAsync(() => getHorario(sumarDias(hoy, -HISTORIA), sumarDias(hoy, 400)))
  const [ciclos, setCiclos] = useState(1)
  const [elegido, setElegido] = useState(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const filas = datos.data || []
  const conocidos = findesConocidos(filas)
  const manana = sumarDias(hoy, 1)
  const ultimo = filas.at(-1)?.fecha > hoy ? filas.at(-1).fecha : hoy
  // Primer fin de semana posterior a lo guardado: el que se puede corregir.
  const finde = sumarDias(sabadoDe(ultimo), 7)
  const tipo = elegido ?? tipoFinde(conocidos, finde)
  const hasta = sumarDias(finde, 21 * ciclos - 1)
  const dias = tipo ? predecir(filas, manana, hasta, { [finde]: tipo }) : []
  // El descanso que empieza después de hoy; si hoy ya descansa, se muestra el que sigue.
  const descanso = agrupar([...filas, ...dias].sort((a, b) => a.fecha.localeCompare(b.fecha))).find((g) => g.libre && g.desde > hoy)

  const guardar = async (e) => {
    e.preventDefault(); setError(''); setOcupado(true)
    try {
      const nuevos = await agregarHorario(dias)
      onSaved(`${nuevos.length === 1 ? '1 día agregado' : `${nuevos.length} días agregados`} al horario, hasta el ${corta(hasta)}.`)
    } catch (err) { setError(err.message); setOcupado(false) }
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal form-dia" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <div><h3>Predecir turnos</h3><small className="tenue">Según su ciclo: descanso, 12 h de día y 12 h de noche.</small></div>
        {datos.loading ? <Cargando /> : datos.error ? <p className="error">{datos.error}</p> : (
          <>
            {descanso && <p className="pos icono-texto nota-prediccion"><Coffee size={18} aria-hidden="true" /> <span>Próximo descanso: <b>{tramo(descanso)}</b></span></p>}
            <div className="campo">
              <span className="campo-titulo">Fin de semana del {corta(finde)}</span>
              <div className="segmentado azul">
                {FINDES.map(([id, texto]) => <button key={id} type="button" className={tipo === id ? 'activo' : ''} aria-pressed={tipo === id} onClick={() => setElegido(id)}>{texto}</button>)}
              </div>
              <small className="tenue">{tipo ? 'Si no es así, elija el correcto y los demás se ajustan.' : 'Faltan fines de semana guardados para reconocer el ciclo. Elija cuál le toca.'}</small>
            </div>
            <div className="campo">
              <span className="campo-titulo">Cuánto predecir</span>
              <div className="segmentado azul">
                {[1, 2, 4].map((n) => <button key={n} type="button" className={ciclos === n ? 'activo' : ''} aria-pressed={ciclos === n} onClick={() => setCiclos(n)}>{n * 3} semanas</button>)}
              </div>
            </div>
            {dias.length > 0 && (
              <ul className="prediccion">
                {agrupar(dias).map((g) => (
                  <li key={g.desde} className={g.libre ? 'libre' : ''}>
                    <span>{tramo(g)}</span>
                    <span>{g.libre ? <b className="pos">Descanso</b> : <><b>{hora12(g.entrada)} – {hora12(g.salida)}</b><small className="tenue">{horas(minutosTurno(g))}{cruzaMedianoche(g) && ' · Noche'}</small></>}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="tenue nota-prediccion">Es una estimación. Al guardar solo se agregan los días sin horario; los que ya tiene no cambian.</p>
          </>
        )}
        {error && <p className="error">{error}</p>}
        <div className="fila-fin"><button type="button" className="btn-sec" onClick={onClose}>Cerrar</button><BotonGuardar ocupado={ocupado} disabled={!dias.length}>Guardar en Mi horario</BotonGuardar></div>
      </form>
    </div>
  )
}
