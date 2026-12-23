import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getMarcaciones, getTurnoAbierto, marcarEntrada, marcarSalida, guardarMarcacion, borrarMarcacion, getConfigLaboral, guardarConfigLaboral } from '../lib/data'
import { useAsync } from '../lib/useAsync'
import { money, hoyCO } from '../lib/format'
import InputMonto from '../lib/InputMonto'
import { cap } from '../lib/etiquetas'
import {
  rangoPeriodo, resumenPeriodo, configPorDefecto, horas, horaLocal, fechaLocal, desdeLocal, diaIso,
  jornadaMaxima, jornadaSemanal, horasDiarias, valorHora, recargoDominical, inicioNocturno, CATEGORIAS, porcentaje, minimoDe, fechaPago,
} from '../lib/laboral'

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
      <div className="titulo-fila">
        <h2>Jornada Laboral</h2>
        <div className="fila">
          <Link className="btn-sec" to="/jornada/colilla">🧾 Comparar Colilla</Link>
          <button className="btn-sec" onClick={() => setVerConfig(true)}>⚙️ Configuración</button>
        </div>
      </div>

      <section className={'tarjeta marcador' + (turno ? ' en-turno' : '')}>
        <div className="marcador-reloj">{new Date(ahora).toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' })}</div>
        <div className="marcador-fecha">{cap(new Date(ahora).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', weekday: 'long', day: 'numeric', month: 'long' }))}</div>
        <p className="marcador-estado">
          {abierto.loading ? 'Cargando…' : turno ? <>En turno desde las <b>{hora12(turno.entrada)}</b> · {horas(enCurso)}</> : 'Fuera de turno'}
        </p>
        <div className="marcar-opciones" role="radiogroup" aria-label="Tipo de marcación">
          {[['entrada', 'Entrada', '→'], ['salida', 'Salida', '←']].map(([k, l, ic]) => (
            <button key={k} type="button" role="radio" aria-checked={opcion === k} className={'marcar-opcion ' + k + (opcion === k ? ' activo' : '')} onClick={() => { setAccion(k); setAviso(''); setError('') }}>
              <span aria-hidden="true">{ic}</span> {l}
            </button>
          ))}
        </div>
        <button className={'btn-marcar ' + opcion} onClick={marcar} disabled={ocupado || abierto.loading || !!bloqueo}>
          Marcar {opcion === 'entrada' ? 'Entrada' : 'Salida'}
        </button>
        {bloqueo && <p className="marcar-bloqueo">{bloqueo}</p>}
        {aviso && <p className="marcar-ok">✓ {aviso}</p>}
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
        <div className="segmentado azul">
          {[['q1', '1ª Quincena'], ['q2', '2ª Quincena'], ['mes', 'Mes']].map(([k, l]) => (
            <button key={k} className={tipo === k ? 'activo' : ''} onClick={() => setTipo(k)}>{l}</button>
          ))}
        </div>
        <small className="tenue">Del {ddmmaaaa(rango.desde)} al {ddmmaaaa(rango.hasta)}</small>
        <PagoDelPeriodo ym={ym} tipo={tipo} desfase={config.desfase_pago ?? 1} />
        <button className="btn btn-resumen" onClick={() => setVerResumen(true)} disabled={!res}>📋 Resumen {tipo === 'mes' ? 'del Mes' : 'de la Quincena'}</button>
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
            <small className="tenue">Cada turno se redondea hacia abajo a horas completas (12 h 10 min = 12 h). Es una estimación según la ley colombiana vigente en cada fecha. No incluye otros descuentos (casino, préstamos, retención). No reemplaza la asesoría de un abogado laboral.</small>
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
                    <button className="btn-icono" onClick={() => setForm(t)} aria-label="Editar turno">✏️</button>
                  </li>
                )
              })}
            </ul>
          </section>
        </>
      )}

      {form && <FormTurno turno={form} onClose={() => setForm(null)} onSaved={() => { setForm(null); recargar() }} />}
      {verResumen && res && <Resumen res={res} config={config} rango={rango} tipo={tipo} ym={ym} onClose={() => setVerResumen(false)} />}
      {verConfig && <FormConfig config={config} onClose={() => setVerConfig(false)} onSaved={() => { setVerConfig(false); cfg.reload() }} />}
    </div>
  )
}

// Dice en qué colilla se pagan las horas extra y recargos del periodo, con acceso directo para compararla.
function PagoDelPeriodo({ ym, tipo, desfase }) {
  const fechas = tipo === 'mes' ? [fechaPago({ ym, tipo: 'q1' }, desfase), fechaPago({ ym, tipo: 'q2' }, desfase)] : [fechaPago({ ym, tipo }, desfase)]
  return (
    <div className="pago-periodo">
      <span>💵 Las horas extra y recargos de este periodo se pagan en {fechas.length > 1 ? 'las colillas' : 'la colilla'} del <b>{fechas.map(ddmmaaaa).join(' y ')}</b>.</span>
      <div className="fila">
        {fechas.map((f) => <Link key={f} className="btn-sec btn-chico" to={`/jornada/colilla?fecha=${f}`}>🧾 Comparar con la del {ddmmaaaa(f).slice(0, 5)}</Link>)}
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

// Hora con hora (1-12), minutos y botones AM/PM. Valor interno en formato 24 h "HH:MM" ('' = vacía).
function CampoHora({ valor, onChange, etiqueta, opcional }) {
  const [h24, m] = valor ? valor.split(':').map(Number) : [null, null]
  const pm = h24 != null && h24 >= 12
  const h12 = h24 == null ? '' : ((h24 + 11) % 12) + 1
  const armar = (h, mi, esPm) => {
    if (h === '' || h == null) return onChange('')
    const hh = (Number(h) % 12) + (esPm ? 12 : 0)
    onChange(`${String(hh).padStart(2, '0')}:${String(mi ?? 0).padStart(2, '0')}`)
  }
  return (
    <div className="campo campo-hora">
      <span className="campo-titulo">{etiqueta}</span>
      <div className="hora-fila">
        <select value={h12} onChange={(e) => armar(e.target.value, m, pm)} aria-label={etiqueta + ' (hora)'}>
          {opcional && <option value="">--</option>}
          {Array.from({ length: 12 }, (_, i) => i + 1).map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <span className="hora-sep">:</span>
        <select value={m ?? ''} onChange={(e) => armar(h12 || 12, Number(e.target.value), pm)} aria-label={etiqueta + ' (minutos)'} disabled={h24 == null}>
          {h24 == null && <option value="">--</option>}
          {Array.from({ length: 60 }, (_, i) => i).map((x) => <option key={x} value={x}>{String(x).padStart(2, '0')}</option>)}
        </select>
        <div className="ampm" role="radiogroup" aria-label="a. m. o p. m.">
          {[['AM', false], ['PM', true]].map(([l, v]) => (
            <button key={l} type="button" role="radio" aria-checked={h24 != null && pm === v} className={h24 != null && pm === v ? 'activo' : ''} onClick={() => armar(h12 || (v ? 12 : 6), m, v)}>{l}</button>
          ))}
        </div>
      </div>
    </div>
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
          <legend>→ Entrada</legend>
          <CampoFecha etiqueta="Fecha" valor={fecha} max={hoy} onChange={(f) => { setFecha(f); if (!turno.id && f) setFechaSalida(f) }} />
          <CampoHora etiqueta="Hora" valor={hEntrada} onChange={setHEntrada} />
        </fieldset>
        <fieldset className="bloque-marca salida">
          <legend>← Salida</legend>
          <CampoFecha etiqueta="Fecha" valor={fechaSalida} max={hoy} onChange={setFechaSalida} />
          <CampoHora etiqueta="Hora" valor={hSalida} onChange={setHSalida} opcional />
        </fieldset>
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
  const pago = conSalario ? [
    ['Salario del periodo', money(res.pago.salario)],
    ['Horas extra y recargos', money(res.pago.recargos)],
    ...(res.pago.auxilio ? [['Auxilio de transporte', money(res.pago.auxilio)]] : []),
    ['Total devengado', money(res.pago.devengado)],
    ['Salud (4 %)', '−' + money(res.pago.salud)],
    ['Pensión (4 %)', '−' + money(res.pago.pension)],
    ['Neto estimado', money(res.pago.neto)],
  ] : []
  const texto = [`ESX · Resumen ${titulo}`, ...filas.map(([a, b]) => `${a}: ${b}`), '',
    'Detalle por tipo de hora:', ...cats.map(([k, l]) => `${l}: ${(res.tot.min[k] / 60).toFixed(2)} h${conSalario && k !== 'ord_diu' ? ' · ' + money(Math.round(res.tot.valorCat[k])) : ''}`),
    ...(pago.length ? ['', 'Pago estimado:', ...pago.map(([a, b]) => `${a}: ${b}`)] : []),
    '', 'Estimación según la ley colombiana vigente; horas redondeadas hacia abajo por turno.'].join('\n')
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
              <tr key={k}><td>{l} <small className="tenue">{k === 'ord_diu' ? '' : `(${porcentaje(k, rango.hasta)} %)`}</small></td><td>{(res.tot.min[k] / 60).toFixed(2)}</td>{conSalario && <td>{k === 'ord_diu' ? 'En el salario' : money(Math.round(res.tot.valorCat[k]))}</td>}</tr>
            ))}</tbody>
          </table>
        )}
        {conSalario ? (
          <dl className="lista-pago">{pago.map(([a, b]) => <div key={a} className={/Total|Neto/.test(a) ? 'total' : ''}><dt>{a}</dt><dd className={b.startsWith('−') ? 'neg' : ''}>{b}</dd></div>)}</dl>
        ) : <p className="tenue">Ingrese su salario base en Configuración para ver el pago estimado.</p>}
        {res.alertas.map((a) => <p key={a} className="aviso">⚠️ {a}</p>)}
        <small className="tenue">Útil para comparar con su colilla de pago. Es una estimación, no un cálculo oficial de nómina.</small>
        <div className="fila-fin"><button type="button" className="btn-sec" onClick={copiar}>{copiado ? '✓ Copiado' : 'Copiar Resumen'}</button><button type="button" className="btn" onClick={onClose}>Cerrar</button></div>
      </div>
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
