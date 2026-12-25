import { useState } from 'react'
import { Link } from 'react-router-dom'
import { getHorario, guardarHorario, borrarHorario } from '../lib/data'
import { useAsync } from '../lib/useAsync'
import { hoyCO } from '../lib/format'
import { diaIso, esFestivo, horaLocal, horas } from '../lib/laboral'
import { cruzaMedianoche, lunesDe, minutosTurno, moverHorario, proximoTurno, semanaDe, sumarDias } from '../lib/horario'
import CampoHora from '../lib/CampoHora'

// Mi Horario: planear los turnos por semana. Se toca un día, se pone la hora y se elige a qué otros días aplica.
// Es lo planeado; las horas realmente trabajadas siguen en Jornada (marcaciones).
const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const DIAS_LARGOS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
const corta = (f) => new Date(f + 'T12:00:00Z').toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const hora12 = (h) => { const [a, m] = h.split(':').map(Number); return `${((a + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${a < 12 ? 'a. m.' : 'p. m.'}` }

export default function Horario() {
  const hoy = hoyCO()
  const [lunes, setLunes] = useState(lunesDe(hoy))
  const semana = semanaDe(lunes)
  const plan = useAsync(() => getHorario(semana[0], semana[6]), [lunes])
  const cerca = useAsync(() => getHorario(sumarDias(hoy, -1), sumarDias(hoy, 14)))
  const [editando, setEditando] = useState(null)
  const [repetir, setRepetir] = useState(false)
  const [aviso, setAviso] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const porFecha = Object.fromEntries((plan.data || []).map((d) => [d.fecha, d]))
  const total = (plan.data || []).reduce((s, d) => s + minutosTurno(d), 0)
  const actual = lunes === lunesDe(hoy)
  const proximo = proximoTurno(cerca.data || [], hoy, horaLocal(Date.now()))

  const listo = (texto) => { setAviso(texto); setError(''); plan.reload(); cerca.reload() }
  const ir = (n) => { setLunes(sumarDias(lunes, n * 7)); setAviso(''); setError('') }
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

  return (
    <div className="pagina jornada">
      <div className="titulo-fila">
        <h2>Mi Horario</h2>
        <Link className="btn-sec" to="/jornada">← Jornada Laboral</Link>
      </div>

      <section className="tarjeta proximo-turno">
        <span className="tenue">Próximo Turno</span>
        {cerca.loading ? <b>Cargando…</b> : proximo
          ? <><b>{proximo.fecha === hoy ? 'Hoy' : proximo.fecha === sumarDias(hoy, 1) ? 'Mañana' : `${DIAS_LARGOS[diaIso(proximo.fecha) - 1]} ${corta(proximo.fecha)}`}</b>
            <span>Entra a las <b>{hora12(proximo.entrada)}</b> y sale a las <b>{hora12(proximo.salida)}</b></span></>
          : <span>No hay turnos programados en los próximos días.</span>}
      </section>

      <section className="tarjeta periodo">
        <div className="periodo-mes">
          <button className="btn-sec" onClick={() => ir(-1)} aria-label="Semana anterior">‹</button>
          <div className="semana-titulo"><b>{actual ? 'Esta Semana' : `Semana del ${corta(semana[0])}`}</b><small className="tenue">{corta(semana[0])} – {corta(semana[6])}</small></div>
          <button className="btn-sec" onClick={() => ir(1)} aria-label="Semana siguiente">›</button>
        </div>
        {!actual && <button className="enlace" onClick={() => { setLunes(lunesDe(hoy)); setAviso('') }}>Volver a esta semana</button>}

        {plan.loading ? <p>Cargando…</p> : plan.error ? <p className="error">{plan.error}</p> : (
          <>
            <ul className="lista-horario">
              {semana.map((f) => {
                const d = porFecha[f]
                return (
                  <li key={f}>
                    <button className={'dia-horario' + (f === hoy ? ' hoy' : '') + (d ? (d.libre ? ' libre' : ' trabajo') : '')} onClick={() => { setAviso(''); setEditando(f) }}>
                      <span className="dia-nombre"><b>{DIAS_LARGOS[diaIso(f) - 1]}</b><small className="tenue">{f === hoy ? 'Hoy' : corta(f)}{esFestivo(f) && ' · Festivo'}</small></span>
                      <span className="dia-hora">
                        {!d ? <span className="tenue">＋ Agregar</span> : d.libre ? 'Descanso'
                          : <>{hora12(d.entrada)} – {hora12(d.salida)}<small className="tenue">{horas(minutosTurno(d))}{cruzaMedianoche(d) && ' · Termina al día siguiente'}</small></>}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <div className="fila-entre"><span className="tenue">Total de la semana</span><b>{horas(total)}</b></div>
          </>
        )}
        <div className="fila">
          <button className="btn-sec" onClick={copiarAnterior} disabled={ocupado || plan.loading}>📋 Copiar Semana Anterior</button>
          <button className="btn-sec" onClick={() => { setAviso(''); setRepetir(true) }} disabled={!plan.data?.length}>🔁 Repetir Esta Semana</button>
        </div>
        {aviso && <p className="pos">✓ {aviso}</p>}
        {error && <p className="error">{error}</p>}
      </section>

      {editando && <FormDia fecha={editando} semana={semana} porFecha={porFecha} onClose={() => setEditando(null)} onSaved={(t) => { setEditando(null); listo(t) }} />}
      {repetir && <FormRepetir filas={plan.data} lunes={lunes} onClose={() => setRepetir(false)} onSaved={(t) => { setRepetir(false); listo(t) }} />}
    </div>
  )
}

function FormDia({ fecha, semana, porFecha, onClose, onSaved }) {
  const actual = porFecha[fecha]
  // Un día nuevo empieza con las horas del último turno puesto en la semana, que suele ser el mismo.
  const base = actual && !actual.libre ? actual : Object.values(porFecha).filter((d) => !d.libre).at(-1)
  const [libre, setLibre] = useState(!!actual?.libre)
  const [entrada, setEntrada] = useState(base?.entrada.slice(0, 5) ?? '06:00')
  const [salida, setSalida] = useState(base?.salida.slice(0, 5) ?? '14:00')
  const [dias, setDias] = useState([fecha])
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const dia = { libre, entrada, salida }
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
        {!libre && (
          <>
            <CampoHora etiqueta="Entrada" valor={entrada} onChange={setEntrada} />
            <CampoHora etiqueta="Salida" valor={salida} onChange={setSalida} />
            {entrada !== salida && <small className="tenue">{horas(minutosTurno(dia))} de turno{cruzaMedianoche(dia) && ', termina al día siguiente'}.</small>}
          </>
        )}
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
          <button className="btn" disabled={ocupado}>Guardar</button>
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
        <h3>Repetir Esta Semana</h3>
        <label>Cuántas semanas
          <select value={n} onChange={(e) => setN(Number(e.target.value))}>{[1, 2, 3, 4, 8, 12].map((x) => <option key={x} value={x}>{x === 1 ? 'La próxima semana' : `Las próximas ${x} semanas`}</option>)}</select>
        </label>
        <p className="tenue">Hasta el {corta(sumarDias(lunes, 7 * n + 6))}. Si alguno de esos días ya tiene horario, se reemplaza.</p>
        {error && <p className="error">{error}</p>}
        <div className="fila-fin"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><button className="btn" disabled={ocupado}>Repetir</button></div>
      </form>
    </div>
  )
}
