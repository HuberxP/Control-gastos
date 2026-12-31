import { useState } from 'react'
import { Clock } from 'lucide-react'
import { borrarMarcacion, guardarMarcacion } from '../../lib/data'
import { hoyCO } from '../../lib/format'
import CampoFecha from '../../lib/CampoFecha'
import CampoHora from '../../lib/CampoHora'
import AvisoTurno from '../../lib/AvisoTurno'
import { corregirTurno } from '../../lib/horario'
import { desdeLocal, fechaLocal, horaLocal, horas } from '../../lib/laboral'
import { aMinutos, esDomingoOFestivo, sugerirTurno, turnoValido } from '../../lib/nomina'
import { turnoTexto } from '../../lib/nominaTexto'

// Agregar o corregir un turno: marcas, turno programado, compensatorio y nota.
export default function FormTurno({ turno, turnos, opciones, onClose, onSaved }) {
  const hoy = hoyCO()
  const [fecha, setFecha] = useState(turno.entrada ? fechaLocal(turno.entrada) : hoy)
  const [hEntrada, setHEntrada] = useState(turno.entrada ? horaLocal(turno.entrada) : '06:00')
  const [fechaSalida, setFechaSalida] = useState(turno.salida ? fechaLocal(turno.salida) : (turno.entrada ? '' : hoy))
  const [hSalida, setHSalida] = useState(turno.salida ? horaLocal(turno.salida) : (turno.entrada ? '' : '18:00'))
  const [programado, setProgramado] = useState(turno.turno ?? '') // '' = el que sugiere la app
  const [otro, setOtro] = useState(!!turno.turno && !turnos.includes(turno.turno))
  const [comp, setComp] = useState(turno.compensatorio ?? null)
  const [nota, setNota] = useState(turno.nota || '')
  const [error, setError] = useState('')
  const sumarDia = (f) => new Date(new Date(f + 'T12:00:00Z').getTime() + 864e5).toISOString().slice(0, 10)
  // Si la salida es más temprano que la entrada el mismo día, se asume que terminó al día siguiente.
  const salidaAuto = (f, h) => (f === fecha && h && h <= hEntrada ? sumarDia(fecha) : f)
  const salidaReal = fechaSalida && hSalida ? salidaAuto(fechaSalida, hSalida) : ''
  const minutos = fecha && salidaReal ? Math.round((new Date(desdeLocal(salidaReal, hSalida)) - new Date(desdeLocal(fecha, hEntrada))) / 60000) : 0
  const sugerido = fecha && salidaReal && minutos > 0 ? sugerirTurno(aMinutos(desdeLocal(fecha, hEntrada)), aMinutos(desdeLocal(salidaReal, hSalida)), turnos) : null
  const [otroIni, otroFin] = (otro && programado ? programado : '09:00-18:00').split('-')
  const elegirTurno = (v) => { setOtro(v === 'otro'); setProgramado(v === 'otro' ? sugerido?.turno ?? '09:00-18:00' : v) }
  const esDom = [fecha, salidaReal].some((f) => f && esDomingoOFestivo(f, opciones))
  // Igual que en Mi Horario: si la salida nueva queda en un turno larguísimo, se acomoda el AM/PM.
  const [salidaElegida, setSalidaElegida] = useState(!!turno.id)
  const ajustar = (e, s) => { setHEntrada(e); setHSalida((s && corregirTurno({ entrada: e, salida: s }).find((o) => o.campo === 'salida')?.salida) || s) }
  const cambiarSalida = (h, campo) => {
    if (campo === 'ampm') setSalidaElegida(true)
    if (campo === 'ampm' || salidaElegida) setHSalida(h)
    else ajustar(hEntrada, h)
  }
  const guardar = async (e) => {
    e.preventDefault(); setError('')
    try {
      if (!fecha) throw new Error('Elija una fecha de entrada válida (dd/mm/aaaa) que no sea futura.')
      if (!hEntrada) throw new Error('Seleccione la hora de entrada.')
      const entrada = desdeLocal(fecha, hEntrada)
      const salida = hSalida ? desdeLocal(salidaAuto(fechaSalida || fecha, hSalida), hSalida) : null
      if (new Date(entrada) > new Date()) throw new Error('La entrada no puede ser una hora futura.')
      if (salida && new Date(salida) > new Date()) throw new Error('La salida no puede ser una hora futura.')
      if (programado && !turnoValido(programado)) throw new Error('El turno programado no puede empezar y terminar a la misma hora.')
      await guardarMarcacion({ turno: programado || null, compensatorio: esDom ? comp : null, id: turno.id, entrada, salida, nota: nota.trim() || null })
      onSaved()
    } catch (err) {
      const m = err.message
      setError(m.includes('cruza') ? 'Este turno se cruza con otro ya registrado.' : m.includes('un_turno_abierto') ? 'Ya hay un turno abierto. Ciérrelo antes de dejar otro sin salida.' : m)
    }
  }
  const borrar = async () => {
    if (!window.confirm('¿Eliminar este turno?')) return
    try { await borrarMarcacion(turno.id); onSaved() } catch (err) { setError(err.message) }
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal form-turno" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>{turno.id ? 'Editar turno' : 'Agregar turno manual'}</h3>
        <fieldset className="bloque-marca entrada">
          <legend>Entrada</legend>
          <CampoFecha etiqueta="Fecha de entrada" valor={fecha} max={hoy} onChange={(f) => { setFecha(f); if (!turno.id && f) setFechaSalida(f) }} />
          <CampoHora sinTitulo etiqueta="Entrada" valor={hEntrada} onChange={(h) => (salidaElegida ? setHEntrada(h) : ajustar(h, hSalida))} />
        </fieldset>
        <fieldset className="bloque-marca salida">
          <legend>Salida</legend>
          <CampoFecha etiqueta="Fecha de salida" valor={fechaSalida} max={hoy} onChange={setFechaSalida} />
          <CampoHora sinTitulo etiqueta="Salida" valor={hSalida} onChange={cambiarSalida} opcional="Sin salida" />
        </fieldset>
        {!hSalida && <p className="duracion"><Clock size={18} aria-hidden="true" /><span>Sin hora de salida: el turno queda abierto.</span></p>}
        {minutos > 0 && <p className="duracion"><Clock size={18} aria-hidden="true" /><span><b>{horas(minutos)}</b> de turno{salidaReal !== fecha && ', termina al día siguiente'}</span></p>}
        {minutos > 14 * 60 && minutos < 24 * 60 && <AvisoTurno entrada={hEntrada} salida={hSalida} onCorregir={(o) => { setHEntrada(o.entrada); setHSalida(o.salida); setFechaSalida(fecha); setSalidaElegida(true) }} />}
        <label>Turno programado
          <select value={otro ? 'otro' : programado} onChange={(e) => elegirTurno(e.target.value)}>
            <option value="">{sugerido ? `Sugerido: ${turnoTexto(sugerido.turno)}` : 'El que sugiera la app'}</option>
            {turnos.map((t) => <option key={t} value={t}>{turnoTexto(t)}</option>)}
            <option value="otro">Otro horario</option>
          </select>
        </label>
        {otro && <div className="fila">
          <CampoHora etiqueta="Inicio del turno" valor={otroIni} onChange={(h) => setProgramado(`${h}-${otroFin}`)} />
          <CampoHora etiqueta="Fin del turno" valor={otroFin} onChange={(h) => setProgramado(`${otroIni}-${h}`)} />
        </div>}
        {esDom && <label>¿Hubo día compensatorio por este domingo o festivo?
          <select value={comp == null ? '' : comp ? 'si' : 'no'} onChange={(e) => setComp(e.target.value === '' ? null : e.target.value === 'si')}><option value="">No sé</option><option value="si">Sí</option><option value="no">No</option></select>
        </label>}
        <input value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} aria-label="Nota (opcional)" placeholder="Nota (opcional)" />
        {error && <p className="error">{error}</p>}
        <div className="fila-fin">
          {turno.id && <button type="button" className="btn-peligro" onClick={borrar}>Eliminar</button>}
          <button type="button" className="btn-sec" onClick={onClose}>Cancelar</button>
          <button className="btn">Guardar</button>
        </div>
      </form>
    </div>
  )
}
