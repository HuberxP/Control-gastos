import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getMarcaciones, getTurnoAbierto, marcarEntrada, marcarSalida, guardarMarcacion, borrarMarcacion, getConfigLaboral, guardarConfigLaboral } from '../lib/data'
import { useAsync } from '../lib/useAsync'
import { money, hoyCO } from '../lib/format'
import InputMonto from '../lib/InputMonto'
import CampoHora from '../lib/CampoHora'
import { cap } from '../lib/etiquetas'
import { corregirTurno } from '../lib/horario'
import {
  rangoPeriodo, resumenPeriodo, configPorDefecto, horas, horaLocal, fechaLocal, desdeLocal, diaIso,
  jornadaMaxima, jornadaSemanal, horasDiarias, valorHora, recargoDominical, inicioNocturno, CATEGORIAS, porcentaje, minimoDe, fechaPago,
  reglasDe, porcentajeEmpresa, cambiosDeLey, divisorHora, REGLAS_DEFECTO, CATS_AJUSTABLES,
} from '../lib/laboral'
import { Banknote, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, ClipboardList, Clock, FileSearch, LogIn, LogOut, Pencil, Plus, Scale, Settings, Trash2, TriangleAlert } from 'lucide-react'
import Acciones from '../lib/Acciones'
import AvisoTurno from '../lib/AvisoTurno'

// Jornada laboral: marcar entrada/salida, registrar turnos a mano y ver el historial por quincena o mes
// con horas extra, recargos y pago estimado. Los cálculos están en src/lib/laboral.js.
const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const DIAS_LARGOS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
const mesDe = (f) => f.slice(0, 7)
const nombreMes = (ym) => { const [a, m] = ym.split('-').map(Number); return new Date(Date.UTC(a, m - 1, 15)).toLocaleDateString('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' }) }
const moverMes = (ym, n) => { const [a, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(a, m - 1 + n, 1)); return d.toISOString().slice(0, 7) }
const fechaCorta = (f) => `${DIAS_LARGOS[diaIso(f) - 1]} ${ddmmaaaa(f)}`
const ddmmaaaa = (f) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : '')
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
  const [accion, setAccion] = useState(null) // 'entrada' | 'salida'
  const [aviso, setAviso] = useState('')
  const [verResumen, setVerResumen] = useState(false)
  const [verReglas, setVerReglas] = useState(false)
  const [verPago, setVerPago] = useState(false)
  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 15000); return () => clearInterval(t) }, [])

  const config = { ...configPorDefecto, ...(cfg.data || {}) }
  const res = useMemo(() => turnos.data ? resumenPeriodo(turnos.data, config, { ...rango, tipo }, ahora) : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [turnos.data, cfg.data, rango.desde, rango.hasta, tipo, ahora])

  const recargar = () => { turnos.reload(); abierto.reload() }
  const turno = abierto.data
  // Por defecto se sugiere la acción que corresponde (salida si hay turno abierto), pero el usuario elige.
  const opcion = accion || (turno ? 'salida' : 'entrada')
  const bloqueo = opcion === 'entrada' && turno
    ? `Ya marcó entrada a las ${hora12(turno.entrada)}. Marque la salida antes de una nueva entrada.`
    : opcion === 'salida' && !turno && !abierto.loading ? 'No hay una entrada abierta. Marque la entrada primero.' : ''
  const marcar = async () => {
    if (bloqueo) return
    setError(''); setAviso(''); setOcupado(true)
    try {
      const r = opcion === 'salida' ? await marcarSalida(turno.id) : await marcarEntrada()
      setAviso(opcion === 'salida' ? `Salida marcada a las ${hora12(r.salida)}.` : `Entrada marcada a las ${hora12(r.entrada)}.`)
      setAccion(null); recargar()
    } catch (e) { setError(e.message.includes('un_turno_abierto') ? 'Ya hay una entrada abierta.' : e.message) }
    setOcupado(false)
  }

  const enCurso = turno ? Math.round((ahora - new Date(turno.entrada).getTime()) / 60000) : 0
  const sinConfig = !cfg.loading && !cfg.data

  return (
    <div className="pagina jornada">
      <div className="titulo-fila"><h2>Jornada Laboral</h2></div>
      <Acciones items={[
        { icono: CalendarDays, texto: 'Mi Horario', color: 'azul', to: '/horario' },
        { icono: FileSearch, texto: 'Comparar Colilla', color: 'verde', to: '/jornada/colilla' },
        { icono: Scale, texto: 'Reglas de Pago', color: 'violeta', onClick: () => setVerReglas(true) },
        { icono: Settings, texto: 'Configuración', color: 'gris', onClick: () => setVerConfig(true) },
      ]} />

      <section className={'tarjeta marcador' + (turno ? ' en-turno' : '')}>
        <div className="marcador-reloj">{new Date(ahora).toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' })}</div>
        <div className="marcador-fecha">{cap(new Date(ahora).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', weekday: 'long', day: 'numeric', month: 'long' }))}</div>
        <p className="marcador-estado">
          {abierto.loading ? 'Cargando…' : turno ? <>En turno desde las <b>{hora12(turno.entrada)}</b> · {horas(enCurso)}</> : 'Fuera de turno'}
        </p>
        <div className="marcar-opciones" role="radiogroup" aria-label="Tipo de marcación">
          {[['entrada', 'Entrada', LogIn], ['salida', 'Salida', LogOut]].map(([k, l, Icono]) => (
            <button key={k} type="button" role="radio" aria-checked={opcion === k} className={'marcar-opcion ' + k + (opcion === k ? ' activo' : '')} onClick={() => { setAccion(k); setAviso(''); setError('') }}>
              <Icono size={18} aria-hidden="true" /> {l}
            </button>
          ))}
        </div>
        <button className={'btn-marcar ' + opcion} onClick={marcar} disabled={ocupado || abierto.loading || !!bloqueo}>
          Marcar {opcion === 'entrada' ? 'Entrada' : 'Salida'}
        </button>
        {bloqueo && <p className="marcar-bloqueo">{bloqueo}</p>}
        {aviso && <p className="marcar-ok icono-texto"><CircleCheck size={18} aria-hidden="true" /> {aviso}</p>}
        <button className="btn-sec" onClick={() => setForm({})}><Plus size={18} aria-hidden="true" /> Agregar Turno Manual</button>
        {error && <p className="error">{error}</p>}
      </section>

      {sinConfig && (
        <section className="tarjeta aviso">
          <p>Para calcular el valor de las horas extra y recargos, ingrese su <b>salario base</b> y su jornada en <button className="enlace" onClick={() => setVerConfig(true)}>Configuración</button>.</p>
        </section>
      )}

      <section className="tarjeta periodo">
        <div className="periodo-mes">
          <button className="btn-sec" onClick={() => setYm(moverMes(ym, -1))} aria-label="Mes anterior"><ChevronLeft size={18} aria-hidden="true" /></button>
          <b>{cap(nombreMes(ym))}</b>
          <button className="btn-sec" onClick={() => setYm(moverMes(ym, 1))} aria-label="Mes siguiente"><ChevronRight size={18} aria-hidden="true" /></button>
        </div>
        <div className="segmentado azul">
          {[['q1', '1ª Quincena'], ['q2', '2ª Quincena'], ['mes', 'Mes']].map(([k, l]) => (
            <button key={k} className={tipo === k ? 'activo' : ''} onClick={() => setTipo(k)}>{l}</button>
          ))}
        </div>
        <small className="tenue">Del {ddmmaaaa(rango.desde)} al {ddmmaaaa(rango.hasta)}</small>
        <PagoDelPeriodo ym={ym} tipo={tipo} desfase={config.desfase_pago ?? 1} />
        <button className="btn btn-resumen" onClick={() => setVerResumen(true)} disabled={!res}><ClipboardList size={18} aria-hidden="true" /> Resumen {tipo === 'mes' ? 'del Mes' : 'de la Quincena'}</button>
      </section>

      {turnos.loading || !res ? <p>Cargando…</p> : turnos.error ? <p className="error">{turnos.error}</p> : (
        <>
          <div className="kpis kpis-4">
            <div className="tarjeta kpi"><span className="tenue">Horas Trabajadas</span><strong>{horas(res.tot.trabajados)}</strong><small>{res.filas.length} turnos</small></div>
            <div className="tarjeta kpi"><span className="tenue">Horas Extra</span><strong className={res.tot.extra ? 'naranja' : ''}>{horas(res.tot.extra)}</strong><small>Más de {horasDiarias(config, rango.hasta).toFixed(1)} h por día</small></div>
            <div className="tarjeta kpi"><span className="tenue">Horas Nocturnas</span><strong>{horas(res.tot.nocturnas)}</strong><small>Desde las {inicioNocturno(rango.hasta) - 12}:00 p. m.</small></div>
            <div className="tarjeta kpi"><span className="tenue">Domingos y Festivos</span><strong>{horas(res.tot.dominicales)}</strong><small>Recargo {recargoDominical(rango.hasta)} %</small></div>
          </div>

          {res.alertas.map((a) => <p key={a} className="aviso icono-texto"><TriangleAlert size={18} aria-hidden="true" /> {a}</p>)}

          <section className={'tarjeta pago-tarjeta' + (verPago ? ' abierta' : '')}>
            <button type="button" className="pago-cabeza" onClick={() => setVerPago(!verPago)} aria-expanded={verPago} aria-controls="pago-detalle">
              <span className="accion-icono verde"><Banknote size={22} aria-hidden="true" /></span>
              <span className="pago-titulo"><b>Pago Estimado</b><small className="tenue">{res.pago.colillas.length > 1 ? 'Colillas' : 'Colilla'} del {res.pago.colillas.map(ddmmaaaa).join(' y ')}</small></span>
              {config.salario_base > 0 && <span className="pago-neto"><strong>{money(res.pago.neto)}</strong><small className="tenue">Neto</small></span>}
              <ChevronDown size={20} className="flecha" aria-hidden="true" />
            </button>
            {verPago && <div id="pago-detalle" className="pago-detalle">
            {config.salario_base > 0 ? (
              <dl className="lista-pago">
                {lineasPago(res.pago, tipo).map(([a, b, cls]) => <div key={a} className={cls || ''}><dt>{a}</dt><dd className={b.startsWith('−') ? 'neg' : ''}>{b}</dd></div>)}
              </dl>
            ) : <p className="tenue">Ingrese su salario base en Configuración para ver el pago estimado.</p>}
            <small className="tenue">{cambiosDeLey(config) ? `Usa sus reglas de pago (${cambiosDeLey(config)} ajuste${cambiosDeLey(config) > 1 ? 's' : ''} frente a la ley).` : 'Usa los valores de la ley. Si su empresa paga distinto, ajústelo en Reglas de Pago.'} <button type="button" className="enlace" onClick={() => setVerReglas(true)}>Ajustar reglas</button></small>
            <details className="detalle-recargos">
              <summary>Detalle por tipo de hora</summary>
              <table className="tabla-recargos">
                <thead><tr><th>Tipo</th><th>Horas</th><th>% adicional</th></tr></thead>
                <tbody>
                  {CATEGORIAS.filter(([k]) => res.tot.min[k] > 0).map(([k, l]) => (
                    <tr key={k}><td>{l}</td><td>{(res.tot.min[k] / 60).toFixed(2)}</td><td>{k === 'ord_diu' ? 'Incluida en el salario' : porcentajeEmpresa(k, rango.hasta, reglasDe(config)) + ' %'}</td></tr>
                  ))}
                </tbody>
              </table>
              {config.salario_base > 0 && <small className="tenue">Valor hora ordinaria: {money(Math.round(valorHora(config, rango.hasta)))} (salario ÷ {divisorHora(config, rango.hasta)} h).</small>}
            </details>
            <small className="tenue">Cada turno se redondea hacia abajo a horas completas (12 h 10 min = 12 h). Es una estimación con la ley colombiana vigente en cada fecha y sus reglas de pago. No incluye prima, retención en la fuente ni descuentos que no haya configurado. No reemplaza la asesoría de un abogado laboral.</small>
            </div>}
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
                    <div className="turno-total"><b>{horas(r.trabajados)}</b>{r.real - r.trabajados > 0 && !r.abierto && <small className="tenue turno-real">Real {horas(r.real)}</small>}</div>
                    <div className="turno-chips">
                      {r.extra > 0 && <span className="chip naranja">Extra {horas(r.extra)}</span>}
                      {r.nocturnas > 0 && <span className="chip">Nocturna {horas(r.nocturnas)}</span>}
                      {t.origen === 'manual' && <span className="chip tenue">Manual</span>}
                      {t.nota && <small className="tenue">{t.nota}</small>}
                    </div>
                    <button className="btn-icono" onClick={() => setForm(t)} aria-label="Editar turno"><Pencil size={16} aria-hidden="true" /></button>
                  </li>
                )
              })}
            </ul>
          </section>
        </>
      )}

      {form && <FormTurno turno={form} onClose={() => setForm(null)} onSaved={() => { setForm(null); recargar() }} />}
      {verResumen && res && <Resumen res={res} config={config} rango={rango} tipo={tipo} ym={ym} onClose={() => setVerResumen(false)} />}
      {verReglas && <FormReglas config={config} onClose={() => setVerReglas(false)} onSaved={() => { setVerReglas(false); cfg.reload() }} />}
      {verConfig && <FormConfig config={config} onClose={() => setVerConfig(false)} onSaved={() => { setVerConfig(false); cfg.reload() }} />}
    </div>
  )
}

// Dice en qué colilla se pagan las horas extra y recargos del periodo, con acceso directo para compararla.
function PagoDelPeriodo({ ym, tipo, desfase }) {
  const fechas = tipo === 'mes' ? [fechaPago({ ym, tipo: 'q1' }, desfase), fechaPago({ ym, tipo: 'q2' }, desfase)] : [fechaPago({ ym, tipo }, desfase)]
  return (
    <div className="pago-periodo">
      <span>Las horas extra y recargos de este periodo se pagan en {fechas.length > 1 ? 'las colillas' : 'la colilla'} del <b>{fechas.map(ddmmaaaa).join(' y ')}</b>.</span>
      <div className="fila">
        {fechas.map((f) => <Link key={f} className="btn-sec btn-chico" to={`/jornada/colilla?fecha=${f}`}><FileSearch size={16} aria-hidden="true" /> Comparar con la del {ddmmaaaa(f).slice(0, 5)}</Link>)}
      </div>
    </div>
  )
}

// Fecha en formato dd/mm/aaaa (texto con máscara, independiente del idioma del navegador).
function CampoFecha({ valor, onChange, etiqueta, max }) {
  const [texto, setTexto] = useState(ddmmaaaa(valor))
  // Solo se sincroniza desde afuera cuando llega una fecha completa distinta (no borra lo que se está escribiendo).
  useEffect(() => { if (valor && ddmmaaaa(valor) !== texto) setTexto(ddmmaaaa(valor)) }, [valor]) // eslint-disable-line react-hooks/exhaustive-deps
  const cambiar = (e) => {
    const d = e.target.value.replace(/\D/g, '').slice(0, 8)
    const t = d.length > 4 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}` : d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d
    setTexto(t)
    if (d.length === 8) {
      const f = `${d.slice(4)}-${d.slice(2, 4)}-${d.slice(0, 2)}`
      const ok = !isNaN(new Date(f + 'T12:00:00Z')) && new Date(f + 'T12:00:00Z').toISOString().slice(0, 10) === f
      onChange(ok && (!max || f <= max) ? f : '')
    } else onChange('')
  }
  return (
    <label className="campo-fecha">{etiqueta}
      <input inputMode="numeric" placeholder="dd/mm/aaaa" value={texto} onChange={cambiar} maxLength={10} />
    </label>
  )
}

function FormTurno({ turno, onClose, onSaved }) {
  const hoy = hoyCO()
  const [fecha, setFecha] = useState(turno.entrada ? fechaLocal(turno.entrada) : hoy)
  const [hEntrada, setHEntrada] = useState(turno.entrada ? horaLocal(turno.entrada) : '06:00')
  const [fechaSalida, setFechaSalida] = useState(turno.salida ? fechaLocal(turno.salida) : (turno.entrada ? '' : hoy))
  const [hSalida, setHSalida] = useState(turno.salida ? horaLocal(turno.salida) : (turno.entrada ? '' : '18:00'))
  const [nota, setNota] = useState(turno.nota || '')
  const [error, setError] = useState('')
  const sumarDia = (f) => new Date(new Date(f + 'T12:00:00Z').getTime() + 864e5).toISOString().slice(0, 10)
  // Si la salida es más temprano que la entrada el mismo día, se asume que terminó al día siguiente.
  const salidaAuto = (f, h) => (f === fecha && h && h <= hEntrada ? sumarDia(fecha) : f)
  const salidaReal = fechaSalida && hSalida ? salidaAuto(fechaSalida, hSalida) : ''
  const minutos = fecha && salidaReal ? Math.round((new Date(desdeLocal(salidaReal, hSalida)) - new Date(desdeLocal(fecha, hEntrada))) / 60000) : 0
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
      if (!fecha) throw new Error('Escriba una fecha de entrada válida (dd/mm/aaaa) que no sea futura.')
      if (!hEntrada) throw new Error('Seleccione la hora de entrada.')
      const entrada = desdeLocal(fecha, hEntrada)
      const salida = hSalida ? desdeLocal(salidaAuto(fechaSalida || fecha, hSalida), hSalida) : null
      if (new Date(entrada) > new Date()) throw new Error('La entrada no puede ser una hora futura.')
      if (salida && new Date(salida) > new Date()) throw new Error('La salida no puede ser una hora futura.')
      await guardarMarcacion({ id: turno.id, entrada, salida, nota: nota.trim() || null })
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
        <h3>{turno.id ? 'Editar Turno' : 'Agregar Turno Manual'}</h3>
        <fieldset className="bloque-marca entrada">
          <legend>Entrada</legend>
          <CampoFecha etiqueta="Fecha" valor={fecha} max={hoy} onChange={(f) => { setFecha(f); if (!turno.id && f) setFechaSalida(f) }} />
          <CampoHora etiqueta="Hora" valor={hEntrada} onChange={(h) => (salidaElegida ? setHEntrada(h) : ajustar(h, hSalida))} />
        </fieldset>
        <fieldset className="bloque-marca salida">
          <legend>Salida</legend>
          <CampoFecha etiqueta="Fecha" valor={fechaSalida} max={hoy} onChange={setFechaSalida} />
          <CampoHora etiqueta="Hora" valor={hSalida} onChange={cambiarSalida} opcional />
        </fieldset>
        {minutos > 0 && <p className="duracion"><Clock size={18} aria-hidden="true" /><span><b>{horas(minutos)}</b> de turno{salidaReal !== fecha && ', termina al día siguiente'}</span></p>}
        {minutos > 14 * 60 && minutos < 24 * 60 && <AvisoTurno entrada={hEntrada} salida={hSalida} onCorregir={(o) => { setHEntrada(o.entrada); setHSalida(o.salida); setFechaSalida(fecha); setSalidaElegida(true) }} />}
        <small className="tenue">Si la salida es más temprano que la entrada el mismo día, se registra como turno nocturno que termina al día siguiente. Deje la hora de salida en "--" si el turno sigue abierto.</small>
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

function Resumen({ res, config, rango, tipo, ym, onClose }) {
  const [copiado, setCopiado] = useState(false)
  const titulo = `${tipo === 'q1' ? '1ª Quincena' : tipo === 'q2' ? '2ª Quincena' : 'Mes'} · ${cap(nombreMes(ym))}`
  const cats = CATEGORIAS.filter(([k]) => res.tot.min[k] > 0)
  const conSalario = config.salario_base > 0
  const filas = [
    ['Periodo', `${ddmmaaaa(rango.desde)} al ${ddmmaaaa(rango.hasta)}`],
    ['Días trabajados', `${res.dias} (${res.filas.length} turnos)`],
    ['Horas trabajadas', horas(res.tot.trabajados)],
    ['Horas extra', horas(res.tot.extra)],
    ['Horas nocturnas', horas(res.tot.nocturnas)],
    ['Horas en domingos y festivos', horas(res.tot.dominicales)],
  ]
  const pago = conSalario ? lineasPago(res.pago, tipo) : []
  const texto = [`ESX · Resumen ${titulo}`, ...filas.map(([a, b]) => `${a}: ${b}`), '',
    'Detalle por tipo de hora:', ...cats.map(([k, l]) => `${l}: ${(res.tot.min[k] / 60).toFixed(2)} h${conSalario && k !== 'ord_diu' ? ' · ' + money(Math.round(res.tot.valorCat[k])) : ''}`),
    ...(pago.length ? ['', `Pago estimado (colilla del ${res.pago.colillas.map(ddmmaaaa).join(' y ')}):`, ...pago.map(([a, b]) => `${a}: ${b}`)] : []),
    '', 'Estimación con la ley colombiana vigente y sus reglas de pago; horas redondeadas hacia abajo por turno.'].join('\n')
  const copiar = async () => { try { await navigator.clipboard.writeText(texto); setCopiado(true); setTimeout(() => setCopiado(false), 2000) } catch { /* sin permiso */ } }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <div className="tarjeta modal resumen-periodo" onClick={(e) => e.stopPropagation()}>
        <h3>Resumen · {titulo}</h3>
        <dl className="lista-pago">{filas.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
        {cats.length > 0 && (
          <table className="tabla-recargos">
            <thead><tr><th>Tipo de hora</th><th>Horas</th>{conSalario && <th>Valor</th>}</tr></thead>
            <tbody>{cats.map(([k, l]) => (
              <tr key={k}><td>{l} <small className="tenue">{k === 'ord_diu' ? '' : `(${porcentajeEmpresa(k, rango.hasta, reglasDe(config))} %)`}</small></td><td>{(res.tot.min[k] / 60).toFixed(2)}</td>{conSalario && <td>{k === 'ord_diu' ? 'En el salario' : money(Math.round(res.tot.valorCat[k]))}</td>}</tr>
            ))}</tbody>
          </table>
        )}
        {conSalario ? (
          <dl className="lista-pago">{pago.map(([a, b]) => <div key={a} className={/Total|Neto/.test(a) ? 'total' : ''}><dt>{a}</dt><dd className={b.startsWith('−') ? 'neg' : ''}>{b}</dd></div>)}</dl>
        ) : <p className="tenue">Ingrese su salario base en Configuración para ver el pago estimado.</p>}
        {res.alertas.map((a) => <p key={a} className="aviso icono-texto"><TriangleAlert size={18} aria-hidden="true" /> {a}</p>)}
        <small className="tenue">Útil para comparar con su colilla de pago. Es una estimación, no un cálculo oficial de nómina.</small>
        <div className="fila-fin"><button type="button" className="btn-sec" onClick={copiar}>{copiado ? '✓ Copiado' : 'Copiar Resumen'}</button><button type="button" className="btn" onClick={onClose}>Cerrar</button></div>
      </div>
    </div>
  )
}

// Líneas del pago estimado: [etiqueta, valor, clase]. Las usan la tarjeta y el resumen.
function lineasPago(p, tipo) {
  const pct = (n) => String(n).replace('.', ',')
  return [
    [`Salario (${tipo === 'mes' ? 'mes' : 'quincena'})`, money(p.salario)],
    ['Horas extra y recargos', money(p.recargos)],
    ...(p.auxilio ? [['Auxilio de transporte', money(p.auxilio)]] : []),
    ...p.conceptos.filter((c) => c.tipo === 'ingreso').map((c) => [cap(c.nombre), money(c.valor)]),
    ['Total devengado', money(p.devengado), 'total'],
    [`Salud (${pct(p.pctSalud)} %)`, '−' + money(p.salud)],
    [`Pensión (${pct(p.pctPension)} %)`, '−' + money(p.pension)],
    ...p.conceptos.filter((c) => c.tipo === 'descuento').map((c) => [cap(c.nombre), '−' + money(c.valor)]),
    ['Neto estimado', money(p.neto), 'total'],
  ]
}

// Reglas de pago de la empresa: porcentajes por tipo de hora, valor hora, aportes y bonos o descuentos fijos.
// Lo que se deje vacío usa la ley. Se guarda en jornada_config.reglas_pago.
function FormReglas({ config, onClose, onSaved }) {
  const hoy = hoyCO()
  const actual = reglasDe(config)
  const [r, setR] = useState({
    porcentajes: Object.fromEntries(CATS_AJUSTABLES.map((k) => [k, actual.porcentajes[k] ?? ''])),
    divisor_hora: actual.divisor_hora ?? '', salud: actual.salud, pension: actual.pension,
    horas_dia: actual.horas_dia ?? '', dia_inicio: actual.dia_inicio, domingo_completo: actual.domingo_completo,
    conceptos: actual.conceptos.map((c) => ({ ...c })),
  })
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const divisorLey = jornadaSemanal(config, hoy) * 5
  const setPct = (k, v) => setR((x) => ({ ...x, porcentajes: { ...x.porcentajes, [k]: v } }))
  const setConcepto = (i, cambio) => setR((x) => ({ ...x, conceptos: x.conceptos.map((c, j) => (j === i ? { ...c, ...cambio } : c)) }))
  const nuevoConcepto = () => setR((x) => ({ ...x, conceptos: [...x.conceptos, { nombre: '', tipo: 'ingreso', valor: '', cuando: 'cada', salarial: false }] }))
  const restablecer = () => setR({ porcentajes: Object.fromEntries(CATS_AJUSTABLES.map((k) => [k, ''])), divisor_hora: '', salud: REGLAS_DEFECTO.salud, pension: REGLAS_DEFECTO.pension, horas_dia: '', dia_inicio: false, domingo_completo: false, conceptos: r.conceptos })
  const guardar = async (e) => {
    e.preventDefault(); setError('')
    const porcentajes = {}
    for (const [k, v] of Object.entries(r.porcentajes)) {
      if (v === '' || v == null) continue
      const n = Number(String(v).replace(',', '.'))
      if (!Number.isFinite(n) || n < 0 || n > 500) return setError('Los porcentajes deben estar entre 0 y 500.')
      porcentajes[k] = n
    }
    const divisor = r.divisor_hora === '' ? null : Number(r.divisor_hora)
    if (divisor != null && (!(divisor > 0) || divisor > 400)) return setError('El divisor del valor hora debe estar entre 1 y 400.')
    const salud = Number(String(r.salud).replace(',', '.')), pension = Number(String(r.pension).replace(',', '.'))
    if (!(salud >= 0 && salud <= 30) || !(pension >= 0 && pension <= 30)) return setError('Los aportes deben estar entre 0 % y 30 %.')
    const conceptos = r.conceptos.filter((c) => Number(c.valor) > 0).map((c) => ({
      nombre: String(c.nombre || '').trim().slice(0, 40) || (c.tipo === 'descuento' ? 'Descuento' : 'Bonificación'),
      tipo: c.tipo === 'descuento' ? 'descuento' : 'ingreso', valor: Math.round(Number(c.valor)),
      cuando: ['cada', 'q1', 'q2'].includes(c.cuando) ? c.cuando : 'cada', salarial: c.tipo !== 'descuento' && !!c.salarial,
    }))
    if (conceptos.length > 15) return setError('Máximo 15 bonos o descuentos.')
    const horasDia = r.horas_dia === '' ? null : Number(String(r.horas_dia).replace(',', '.'))
    if (horasDia != null && !(horasDia > 0 && horasDia <= 12)) return setError('Las horas ordinarias por día deben estar entre 1 y 12.')
    setOcupado(true)
    try {
      await guardarConfigLaboral({ reglas_pago: { porcentajes, divisor_hora: divisor, salud, pension, conceptos, horas_dia: horasDia, dia_inicio: !!r.dia_inicio, domingo_completo: !!r.domingo_completo } })
      onSaved()
    } catch (err) { setError(err.message) }
    setOcupado(false)
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal form-reglas" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>Reglas de Pago</h3>
        <p className="tenue">Ajuste cómo le paga su empresa para que el pago estimado se parezca a su colilla. Deje vacío lo que se paga según la ley. La comparación de colilla siempre revisa contra la ley.</p>

        <fieldset>
          <legend>1. Valor de la Hora</legend>
          <label>Divisor del salario
            <input type="number" min="1" max="400" step="0.5" placeholder={`Ley: ${divisorLey}`} value={r.divisor_hora} onChange={(e) => setR({ ...r, divisor_hora: e.target.value })} />
          </label>
          <small className="tenue">Valor hora = salario ÷ divisor = {config.salario_base > 0 ? money(Math.round(config.salario_base / (Number(r.divisor_hora) || divisorLey))) : '—'}. Lo ve en su colilla como "valor hora".</small>
        </fieldset>

        <fieldset>
          <legend>2. Cómo Cuenta las Horas</legend>
          <label>Horas ordinarias por día
            <input type="number" min="1" max="12" step="0.5" placeholder={`Según su jornada: ${horasDiarias({ ...config, reglas_pago: {} }, hoy).toFixed(1)}`} value={r.horas_dia} onChange={(e) => setR({ ...r, horas_dia: e.target.value })} />
          </label>
          <small className="tenue">Lo que pase de aquí en un turno cuenta como hora extra. Ej.: turnos de 8 h → 8.</small>
          <label className="check"><input type="checkbox" checked={!!r.dia_inicio} onChange={(e) => setR({ ...r, dia_inicio: e.target.checked })} /> El turno cuenta como del día en que empieza</label>
          <small className="tenue">Ej.: un turno de sábado 6 p. m. a domingo 7 a. m. no lleva recargo dominical; uno que empieza el domingo sí, completo.</small>
          <label className="check"><input type="checkbox" checked={!!r.domingo_completo} onChange={(e) => setR({ ...r, domingo_completo: e.target.checked })} /> Los domingos se pagan con la hora completa</label>
          <small className="tenue">En la colilla aparece como "Recargo Domin Diur 190 %" o "Recar Noct Domin 220 %". Los festivos siguen pagando solo el recargo.</small>
        </fieldset>

        <fieldset>
          <legend>3. Porcentaje por Tipo de Hora</legend>
          <table className="tabla-reglas">
            <thead><tr><th>Tipo de hora</th><th>Ley hoy</th><th>Su empresa</th></tr></thead>
            <tbody>{[...CATEGORIAS.filter(([k]) => k !== 'ord_diu'), ...(r.domingo_completo ? [['dom_diu_completo', 'Domingo Diurno (hora completa)'], ['dom_noc_completo', 'Domingo Nocturno (hora completa)']] : [])].map(([k, l]) => (
              <tr key={k} className={r.porcentajes[k] !== '' && Number(r.porcentajes[k]) !== porcentaje(k, hoy) ? 'distinto' : ''}>
                <td>{l}</td><td>{porcentaje(k, hoy)} %</td>
                <td><input type="number" min="0" max="500" step="0.01" inputMode="decimal" placeholder={String(porcentaje(k, hoy))} value={r.porcentajes[k]} onChange={(e) => setPct(k, e.target.value)} aria-label={`Porcentaje ${l}`} /></td>
              </tr>
            ))}</tbody>
          </table>
          <small className="tenue">Recargos ordinarios: solo el adicional (ej. nocturno 35 %). Horas extra: la hora completa más el recargo (ej. extra diurna 125 %). Un valor fijo no cambia cuando la ley sube.</small>
        </fieldset>

        <fieldset>
          <legend>4. Aportes del Trabajador</legend>
          <div className="grid-config">
            <label>Salud (%)<input type="number" min="0" max="30" step="0.01" value={r.salud} onChange={(e) => setR({ ...r, salud: e.target.value })} /></label>
            <label>Pensión (%)<input type="number" min="0" max="30" step="0.01" value={r.pension} onChange={(e) => setR({ ...r, pension: e.target.value })} /></label>
          </div>
          <small className="tenue">Por ley: 4 % y 4 %. Si gana más de 4 mínimos, pensión puede llevar 1 % adicional (fondo de solidaridad).</small>
        </fieldset>

        <fieldset>
          <legend>5. Bonos y Descuentos Fijos</legend>
          {r.conceptos.length === 0 && <p className="tenue">Ej.: bono por desempeño, descuento de casino o cuota de préstamo.</p>}
          <ul className="reglas-conceptos">
            {r.conceptos.map((c, i) => (
              <li key={i} className="concepto-fila">
                <input className="cf-nombre" placeholder="Nombre (ej. Descuento Casino)" maxLength={40} value={c.nombre} onChange={(e) => setConcepto(i, { nombre: e.target.value })} aria-label="Nombre del concepto" />
                <select className="cf-tipo" value={c.tipo} onChange={(e) => setConcepto(i, { tipo: e.target.value })} aria-label="Tipo"><option value="ingreso">Ingreso</option><option value="descuento">Descuento</option></select>
                <InputMonto className="cf-valor" min={0} value={c.valor} onChange={(e) => setConcepto(i, { valor: e.target.value })} />
                <select className="cf-cuando" value={c.cuando} onChange={(e) => setConcepto(i, { cuando: e.target.value })} aria-label="Cuándo"><option value="cada">Cada quincena</option><option value="q1">Colilla del 15</option><option value="q2">Colilla de fin de mes</option></select>
                {c.tipo === 'ingreso' && <label className="check cf-check"><input type="checkbox" checked={!!c.salarial} onChange={(e) => setConcepto(i, { salarial: e.target.checked })} /> Paga salud y pensión</label>}
                <button type="button" className="btn-icono cf-quitar" onClick={() => setR((x) => ({ ...x, conceptos: x.conceptos.filter((_, j) => j !== i) }))} aria-label="Quitar"><Trash2 size={16} aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
          <button type="button" className="btn-sec" onClick={nuevoConcepto}><Plus size={18} aria-hidden="true" /> Agregar Bono o Descuento</button>
          <small className="tenue">Si el valor cambia cada quincena (como un bono por resultados), ponga un valor aproximado.</small>
        </fieldset>

        {error && <p className="error">{error}</p>}
        <div className="fila-fin">
          <button type="button" className="btn-sec" onClick={restablecer}>Volver a la Ley</button>
          <button type="button" className="btn-sec" onClick={onClose}>Cancelar</button>
          <button className="btn" disabled={ocupado}>Guardar</button>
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
        desfase_pago: Number(c.desfase_pago ?? 1),
      })
      onSaved()
    } catch (err) { setError(err.message) }
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal form-config" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>Configuración Laboral</h3>
        <div className="grid-config">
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
        <label>¿Cuándo le pagan las horas extra y recargos?
          <select value={c.desfase_pago ?? 1} onChange={(e) => setC({ ...c, desfase_pago: Number(e.target.value) })}>
            <option value={0}>En la colilla de la misma quincena</option>
            <option value={1}>En la colilla de la quincena siguiente</option>
            <option value={2}>Dos quincenas después</option>
          </select>
        </label>
        <small className="tenue">Ejemplo con "quincena siguiente": las horas del 16 al 30 de noviembre se pagan en la colilla del 15 de diciembre.</small>
        <div className="grid-config">
          <label>Descanso no pagado por turno (min)<input type="number" min="0" max="240" value={c.pausa_min} onChange={(e) => setC({ ...c, pausa_min: e.target.value })} /></label>
          <label className="check"><input type="checkbox" checked={!!c.auxilio_transporte} onChange={(e) => setC({ ...c, auxilio_transporte: e.target.checked })} /> Recibo auxilio de transporte</label>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="fila-fin"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><button className="btn">Guardar</button></div>
      </form>
    </div>
  )
}
