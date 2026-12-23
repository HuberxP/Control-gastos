import { useEffect, useMemo, useState } from 'react'
import { getMarcaciones, getTurnoAbierto, marcarEntrada, marcarSalida, guardarMarcacion, borrarMarcacion, getConfigLaboral, guardarConfigLaboral } from '../lib/data'
import { useAsync } from '../lib/useAsync'
import { money, hoyCO } from '../lib/format'
import InputMonto from '../lib/InputMonto'
import { cap } from '../lib/etiquetas'
import {
  rangoPeriodo, resumenPeriodo, configPorDefecto, horas, horaLocal, fechaLocal, desdeLocal, diaIso,
  jornadaMaxima, jornadaSemanal, horasDiarias, valorHora, recargoDominical, inicioNocturno, CATEGORIAS, porcentaje, minimoDe,
} from '../lib/laboral'

// Jornada laboral: marcar entrada/salida, registrar turnos a mano y ver el historial por quincena o mes
// con horas extra, recargos y pago estimado. Los cálculos están en src/lib/laboral.js.
const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const DIAS_LARGOS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
const mesDe = (f) => f.slice(0, 7)
const nombreMes = (ym) => { const [a, m] = ym.split('-').map(Number); return new Date(Date.UTC(a, m - 1, 15)).toLocaleDateString('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' }) }
const moverMes = (ym, n) => { const [a, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(a, m - 1 + n, 1)); return d.toISOString().slice(0, 7) }
const fechaCorta = (f) => `${DIAS_LARGOS[diaIso(f) - 1]} ${Number(f.slice(8))}`
const hora12 = (ts) => new Date(ts).toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' })

export default function Jornada() {
  const hoy = hoyCO()
  const [ym, setYm] = useState(mesDe(hoy))
  const [tipo, setTipo] = useState(Number(hoy.slice(8)) <= 15 ? 'q1' : 'q2')
  const rango = rangoPeriodo(ym, tipo)
  const turnos = useAsync(() => getMarcaciones(rango.desde, rango.hasta), [rango.desde, rango.hasta])
  const abierto = useAsync(getTurnoAbierto)
  const cfg = useAsync(getConfigLaboral)
  const [form, setForm] = useState(null)
  const [verConfig, setVerConfig] = useState(false)
  const [error, setError] = useState('')
  const [ahora, setAhora] = useState(Date.now())
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 15000); return () => clearInterval(t) }, [])

  const config = { ...configPorDefecto, ...(cfg.data || {}) }
  const res = useMemo(() => turnos.data ? resumenPeriodo(turnos.data, config, { ...rango, tipo }, ahora) : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [turnos.data, cfg.data, rango.desde, rango.hasta, tipo, ahora])

  const recargar = () => { turnos.reload(); abierto.reload() }
  const marcar = async () => {
    setError(''); setOcupado(true)
    try { abierto.data ? await marcarSalida(abierto.data.id) : await marcarEntrada(); recargar() }
    catch (e) { setError(e.message) }
    setOcupado(false)
  }

  const turno = abierto.data
  const enCurso = turno ? Math.round((ahora - new Date(turno.entrada).getTime()) / 60000) : 0
  const sinConfig = !cfg.loading && !cfg.data

  return (
    <div className="pagina jornada">
      <div className="titulo-fila">
        <h2>Jornada Laboral</h2>
        <button className="btn-sec" onClick={() => setVerConfig(true)}>⚙️ Configuración</button>
      </div>

      <section className={'tarjeta marcador' + (turno ? ' en-turno' : '')}>
        <div className="marcador-reloj">{new Date(ahora).toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' })}</div>
        <div className="marcador-fecha">{cap(new Date(ahora).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', weekday: 'long', day: 'numeric', month: 'long' }))}</div>
        <p className="marcador-estado">
          {abierto.loading ? 'Cargando…' : turno ? <>En turno desde las <b>{hora12(turno.entrada)}</b> · {horas(enCurso)}</> : 'Fuera de turno'}
        </p>
        <button className={'btn-marcar ' + (turno ? 'salida' : 'entrada')} onClick={marcar} disabled={ocupado || abierto.loading}>
          {turno ? 'Marcar Salida' : 'Marcar Entrada'}
        </button>
        <button className="btn-sec" onClick={() => setForm({})}>＋ Agregar Turno Manual</button>
        {error && <p className="error">{error}</p>}
      </section>

      {sinConfig && (
        <section className="tarjeta aviso">
          <p>Para calcular el valor de las horas extra y recargos, ingrese su <b>salario base</b> y su jornada en <button className="enlace" onClick={() => setVerConfig(true)}>Configuración</button>.</p>
        </section>
      )}

      <section className="tarjeta periodo">
        <div className="periodo-mes">
          <button className="btn-sec" onClick={() => setYm(moverMes(ym, -1))} aria-label="Mes anterior">‹</button>
          <b>{cap(nombreMes(ym))}</b>
          <button className="btn-sec" onClick={() => setYm(moverMes(ym, 1))} aria-label="Mes siguiente">›</button>
        </div>
        <div className="segmentado">
          {[['q1', '1ª Quincena'], ['q2', '2ª Quincena'], ['mes', 'Mes']].map(([k, l]) => (
            <button key={k} className={tipo === k ? 'activo' : ''} onClick={() => setTipo(k)}>{l}</button>
          ))}
        </div>
        <small className="tenue">Del {Number(rango.desde.slice(8))} al {Number(rango.hasta.slice(8))} de {nombreMes(ym).toLowerCase()}</small>
      </section>

      {turnos.loading || !res ? <p>Cargando…</p> : turnos.error ? <p className="error">{turnos.error}</p> : (
        <>
          <div className="kpis kpis-4">
            <div className="tarjeta kpi"><span className="tenue">Horas Trabajadas</span><strong>{horas(res.tot.trabajados)}</strong><small>{res.filas.length} turnos</small></div>
            <div className="tarjeta kpi"><span className="tenue">Horas Extra</span><strong className={res.tot.extra ? 'naranja' : ''}>{horas(res.tot.extra)}</strong><small>Más de {horasDiarias(config, rango.hasta).toFixed(1)} h por día</small></div>
            <div className="tarjeta kpi"><span className="tenue">Horas Nocturnas</span><strong>{horas(res.tot.nocturnas)}</strong><small>Desde las {inicioNocturno(rango.hasta) - 12}:00 p. m.</small></div>
            <div className="tarjeta kpi"><span className="tenue">Domingos y Festivos</span><strong>{horas(res.tot.dominicales)}</strong><small>Recargo {recargoDominical(rango.hasta)} %</small></div>
          </div>

          {res.alertas.map((a) => <p key={a} className="tarjeta aviso">⚠️ {a}</p>)}

          <section className="tarjeta">
            <h3>Pago Estimado del Periodo</h3>
            {config.salario_base > 0 ? (
              <dl className="lista-pago">
                <div><dt>Salario ({tipo === 'mes' ? 'mes' : 'quincena'})</dt><dd>{money(res.pago.salario)}</dd></div>
                <div><dt>Horas extra y recargos</dt><dd>{money(res.pago.recargos)}</dd></div>
                {res.pago.auxilio > 0 && <div><dt>Auxilio de transporte</dt><dd>{money(res.pago.auxilio)}</dd></div>}
                <div className="total"><dt>Total devengado</dt><dd>{money(res.pago.devengado)}</dd></div>
                <div><dt>Salud (4 %)</dt><dd className="neg">−{money(res.pago.salud)}</dd></div>
                <div><dt>Pensión (4 %)</dt><dd className="neg">−{money(res.pago.pension)}</dd></div>
                <div className="total"><dt>Neto estimado</dt><dd>{money(res.pago.neto)}</dd></div>
              </dl>
            ) : <p className="tenue">Ingrese su salario base en Configuración para ver el pago estimado.</p>}
            <details className="detalle-recargos">
              <summary>Detalle por tipo de hora</summary>
              <table className="tabla-recargos">
                <thead><tr><th>Tipo</th><th>Horas</th><th>% adicional</th></tr></thead>
                <tbody>
                  {CATEGORIAS.filter(([k]) => res.tot.min[k] > 0).map(([k, l]) => (
                    <tr key={k}><td>{l}</td><td>{(res.tot.min[k] / 60).toFixed(2)}</td><td>{k === 'ord_diu' ? 'Incluida en el salario' : porcentaje(k, rango.hasta) + ' %'}</td></tr>
                  ))}
                </tbody>
              </table>
              {config.salario_base > 0 && <small className="tenue">Valor hora ordinaria: {money(Math.round(valorHora(config, rango.hasta)))} (salario ÷ {jornadaSemanal(config, rango.hasta) * 5} h).</small>}
            </details>
            <small className="tenue">Es una estimación según la ley colombiana vigente en cada fecha. No incluye otros descuentos (casino, préstamos, retención). No reemplaza la asesoría de un abogado laboral.</small>
          </section>

          <section className="tarjeta">
            <h3>Historial</h3>
            {res.filas.length === 0 && <p className="tenue">No hay turnos registrados en este periodo.</p>}
            <ul className="lista-turnos">
              {res.filas.map((r) => {
                const t = r.turno
                return (
                  <li key={t.id} className={'turno' + (r.abierto ? ' abierto' : '')}>
                    <div className="turno-dia">
                      <b>{fechaCorta(r.dia)}</b>
                      {(r.festivo || r.domingo) && <span className="chip">{r.festivo ? 'Festivo' : 'Domingo'}</span>}
                    </div>
                    <div className="turno-horas">
                      {hora12(t.entrada)} – {t.salida ? hora12(t.salida) : 'en curso'}
                      {t.salida && fechaLocal(t.salida) !== r.dia && <small className="tenue"> (+1 día)</small>}
                    </div>
                    <div className="turno-total"><b>{horas(r.trabajados)}</b></div>
                    <div className="turno-chips">
                      {r.extra > 0 && <span className="chip naranja">Extra {horas(r.extra)}</span>}
                      {r.nocturnas > 0 && <span className="chip">Nocturna {horas(r.nocturnas)}</span>}
                      {t.origen === 'manual' && <span className="chip tenue">Manual</span>}
                      {t.nota && <small className="tenue">{t.nota}</small>}
                    </div>
                    <button className="btn-icono" onClick={() => setForm(t)} aria-label="Editar turno">✏️</button>
                  </li>
                )
              })}
            </ul>
          </section>
        </>
      )}

      {form && <FormTurno turno={form} onClose={() => setForm(null)} onSaved={() => { setForm(null); recargar() }} />}
      {verConfig && <FormConfig config={config} onClose={() => setVerConfig(false)} onSaved={() => { setVerConfig(false); cfg.reload() }} />}
    </div>
  )
}

function FormTurno({ turno, onClose, onSaved }) {
  const hoy = hoyCO()
  const [fecha, setFecha] = useState(turno.entrada ? fechaLocal(turno.entrada) : hoy)
  const [hEntrada, setHEntrada] = useState(turno.entrada ? horaLocal(turno.entrada) : '07:00')
  const [fechaSalida, setFechaSalida] = useState(turno.salida ? fechaLocal(turno.salida) : (turno.entrada ? '' : hoy))
  const [hSalida, setHSalida] = useState(turno.salida ? horaLocal(turno.salida) : (turno.entrada ? '' : '16:00'))
  const [nota, setNota] = useState(turno.nota || '')
  const [error, setError] = useState('')
  // Si la salida es más temprano que la entrada y es el mismo día, se asume que terminó al día siguiente.
  const salidaAuto = (f, h) => (f === fecha && h && h <= hEntrada ? new Date(new Date(fecha + 'T12:00:00Z').getTime() + 864e5).toISOString().slice(0, 10) : f)
  const guardar = async (e) => {
    e.preventDefault(); setError('')
    try {
      const entrada = desdeLocal(fecha, hEntrada)
      const salida = hSalida ? desdeLocal(salidaAuto(fechaSalida || fecha, hSalida), hSalida) : null
      if (salida && new Date(salida) > new Date()) throw new Error('La salida no puede ser una hora futura.')
      await guardarMarcacion({ id: turno.id, entrada, salida, nota: nota.trim() || null })
      onSaved()
    } catch (err) { setError(err.message.includes('cruza') ? 'Este turno se cruza con otro ya registrado.' : err.message) }
  }
  const borrar = async () => {
    if (!window.confirm('¿Eliminar este turno?')) return
    try { await borrarMarcacion(turno.id); onSaved() } catch (err) { setError(err.message) }
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>{turno.id ? 'Editar Turno' : 'Agregar Turno Manual'}</h3>
        <div className="grid-2">
          <label>Fecha de Entrada<input type="date" value={fecha} max={hoy} onChange={(e) => { setFecha(e.target.value); if (!turno.id) setFechaSalida(e.target.value) }} required /></label>
          <label>Hora de Entrada<input type="time" value={hEntrada} onChange={(e) => setHEntrada(e.target.value)} required /></label>
          <label>Fecha de Salida<input type="date" value={fechaSalida} max={hoy} onChange={(e) => setFechaSalida(e.target.value)} /></label>
          <label>Hora de Salida<input type="time" value={hSalida} onChange={(e) => setHSalida(e.target.value)} /></label>
        </div>
        <small className="tenue">Si la salida es más temprano que la entrada el mismo día, se registra como turno nocturno que termina al día siguiente. Deje la salida vacía si el turno sigue abierto.</small>
        <label>Nota (opcional)<input value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} placeholder="Ej. Inventario, cambio de turno" /></label>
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

function FormConfig({ config, onClose, onSaved }) {
  const [c, setC] = useState({ ...config, dias_laborales: [...(config.dias_laborales || [])] })
  const [error, setError] = useState('')
  const hoy = hoyCO()
  const { smmlv, auxilio } = minimoDe(Number(hoy.slice(0, 4)))
  const max = jornadaMaxima(hoy)
  const alternarDia = (d) => setC((x) => ({ ...x, dias_laborales: x.dias_laborales.includes(d) ? x.dias_laborales.filter((y) => y !== d) : [...x.dias_laborales, d].sort() }))
  const guardar = async (e) => {
    e.preventDefault(); setError('')
    if (!c.dias_laborales.length) return setError('Seleccione al menos un día laboral.')
    try {
      await guardarConfigLaboral({
        salario_base: Number(c.salario_base) || 0,
        jornada_semanal: c.jornada_semanal ? Number(c.jornada_semanal) : null,
        dias_laborales: c.dias_laborales, pausa_min: Number(c.pausa_min) || 0, auxilio_transporte: !!c.auxilio_transporte,
      })
      onSaved()
    } catch (err) { setError(err.message) }
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>Configuración Laboral</h3>
        <div className="grid-2">
          <label>Salario Base Mensual<InputMonto className="input-monto" min={0} value={c.salario_base || ''} onChange={(e) => setC({ ...c, salario_base: e.target.value })} /></label>
          <label>Jornada Semanal (horas)<input type="number" step="0.5" min="1" max={max} placeholder={`Máximo legal: ${max}`} value={c.jornada_semanal ?? ''} onChange={(e) => setC({ ...c, jornada_semanal: e.target.value })} /></label>
        </div>
        <small className="tenue">Salario mínimo {hoy.slice(0, 4)}: {money(smmlv)}. Auxilio de transporte: {money(auxilio)} (si gana hasta 2 mínimos). Deje la jornada vacía para usar el máximo legal ({max} h).</small>
        <div className="campo">
          <span className="campo-titulo">Días Laborales</span>
          <div className="dias">
            {DIAS.map((d, i) => (
              <button type="button" key={d} className={'dia' + (c.dias_laborales.includes(i + 1) ? ' activo' : '')} onClick={() => alternarDia(i + 1)}>{d}</button>
            ))}
          </div>
          <small className="tenue">Horas ordinarias por día: {(jornadaSemanal(c, hoy) / (c.dias_laborales.length || 1)).toFixed(2)} h. Lo que pase de ahí cuenta como hora extra.</small>
        </div>
        <div className="grid-2">
          <label>Descanso no pagado por turno (min)<input type="number" min="0" max="240" value={c.pausa_min} onChange={(e) => setC({ ...c, pausa_min: e.target.value })} /></label>
          <label className="check"><input type="checkbox" checked={!!c.auxilio_transporte} onChange={(e) => setC({ ...c, auxilio_transporte: e.target.checked })} /> Recibo auxilio de transporte</label>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="fila-fin"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><button className="btn">Guardar</button></div>
      </form>
    </div>
  )
}
