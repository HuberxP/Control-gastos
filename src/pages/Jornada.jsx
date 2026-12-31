import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getMarcaciones, getNomina, getTurnoAbierto, marcarEntrada, marcarSalida } from '../lib/data'
import { useAsync } from '../lib/useAsync'
import Cargando from '../lib/Cargando'
import { avisar } from '../lib/avisos'
import { hoyCO, fechaLarga } from '../lib/format'
import { cap } from '../lib/etiquetas'
import { rangoPeriodo, horas } from '../lib/laboral'
import { claveQuincena, estimarQuincena, juntar, opcionesDe, rangoMarcaciones, vigente } from '../lib/nomina'
import { AVISOS_PRINCIPALES, colillasDe, factorTexto, filasPago, horasTexto, rangoTexto } from '../lib/nominaTexto'
import { Banknote, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, ClipboardList, FileDown, FileSearch, LogIn, LogOut, Plus, Scale, Settings, TriangleAlert } from 'lucide-react'
import Acciones from '../lib/Acciones'
import Plegable from '../lib/Plegable'
import FormTurno from './jornada/FormTurno'
import TablaDias from './jornada/Dias'
import CompararColilla from './jornada/CompararColilla'
import { FormAjuste, TablaPago, Valor } from './jornada/Pago'

// Jornada laboral: marcar entrada/salida, registrar turnos a mano y ver el historial por quincena o mes
// con horas por tipo y pago estimado. Los cálculos están en src/lib/nomina.js.
const mesDe = (f) => f.slice(0, 7)
const nombreMes = (ym) => { const [a, m] = ym.split('-').map(Number); return new Date(Date.UTC(a, m - 1, 15)).toLocaleDateString('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' }) }
const moverMes = (ym, n) => { const [a, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(a, m - 1 + n, 1)); return d.toISOString().slice(0, 7) }
const hora12 = (ts) => new Date(ts).toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' })

const tituloPeriodo = (ym, tipo) => `${{ q1: '1ª quincena', q2: '2ª quincena', mes: 'Mes' }[tipo]} · ${cap(nombreMes(ym))}`

export default function Jornada() {
  const hoy = hoyCO()
  const [ym, setYm] = useState(mesDe(hoy))
  const [tipo, setTipo] = useState(Number(hoy.slice(8)) <= 15 ? 'q1' : 'q2')
  const rango = rangoPeriodo(ym, tipo)
  const lectura = rangoMarcaciones(rango) // semanas completas, para las horas ley
  const turnos = useAsync(() => getMarcaciones(lectura.desde, lectura.hasta), [lectura.desde, lectura.hasta], 'turnos')
  const abierto = useAsync(getTurnoAbierto, [], 'turno-abierto')
  const cfg = useAsync(getNomina, [], 'nomina')
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const [ahora, setAhora] = useState(Date.now())
  const [ocupado, setOcupado] = useState(false)
  const [accion, setAccion] = useState(null) // 'entrada' | 'salida'
  const [aviso, setAviso] = useState('')
  const [verResumen, setVerResumen] = useState(false)
  const [ajuste, setAjuste] = useState(null)
  const [verPago, setVerPago] = useState(false)
  const [exportando, setExportando] = useState(false)
  const [errorPdf, setErrorPdf] = useState('')
  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 15000); return () => clearInterval(t) }, [])

  const nomina = cfg.data
  const quincenas = tipo === 'mes' ? ['q1', 'q2'].map((x) => claveQuincena({ ym, tipo: x })) : [claveQuincena({ ym, tipo })]
  const res = useMemo(() => (turnos.data && nomina ? juntar(quincenas.map((q) => estimarQuincena({ ...nomina, marcaciones: turnos.data }, q, ahora))) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [turnos.data, nomina, ym, tipo, ahora])
  const colillas = colillasDe(quincenas, nomina?.desfase ?? 1)
  const opciones = opcionesDe(nomina?.opciones)
  const conSalario = nomina && vigente(nomina.parametros, 'salario_mensual', rango.desde) > 0
  const avisos = res ? res.avisos.filter((a) => AVISOS_PRINCIPALES.includes(a.tipo)) : []

  const recargar = () => Promise.all([turnos.reload(), abierto.reload()])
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
      await recargar(); setAccion(null)
    } catch (e) { setError(e.message.includes('un_turno_abierto') ? 'Ya hay una entrada abierta.' : e.message) }
    setOcupado(false)
  }

  const exportar = async () => {
    setErrorPdf(''); setExportando(true)
    try {
      const { exportarMarcaciones } = await import('../lib/marcacionesPdf')
      await exportarMarcaciones({ e: res, avisos, colillas, titulo: tituloPeriodo(ym, tipo), archivo: `marcaciones-${ym}-${{ q1: 'quincena-1', q2: 'quincena-2', mes: 'mes' }[tipo]}.pdf` })
      avisar('PDF descargado')
    } catch { setErrorPdf('No se pudo crear el PDF. Revise su conexión, recargue la aplicación e intente de nuevo.') }
    setExportando(false)
  }

  const enCurso = turno ? Math.round((ahora - new Date(turno.entrada).getTime()) / 60000) : 0

  return (
    <div className="pagina jornada">
      <div className="titulo-fila"><h2>Jornada laboral</h2></div>
      <Acciones items={[
        { icono: CalendarDays, texto: 'Mi horario', color: 'azul', to: '/horario' },
        { icono: FileSearch, texto: 'Revisar colilla', color: 'verde', to: '/jornada/colilla' },
        { icono: Settings, texto: 'Configuración', color: 'gris', to: '/jornada/configuracion' },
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
          {ocupado && <span className="giro" aria-hidden="true" />} Marcar {opcion}
        </button>
        {bloqueo && <p className="marcar-bloqueo">{bloqueo}</p>}
        {aviso && <p className="marcar-ok icono-texto"><CircleCheck size={18} aria-hidden="true" /> {aviso}</p>}
        <button className="btn-sec" onClick={() => setForm({})}><Plus size={18} aria-hidden="true" /> Agregar turno manual</button>
        {error && <p className="error">{error}</p>}
      </section>

      {nomina && !conSalario && <p className="aviso">Para estimar el pago, escriba su salario mensual en <Link to="/jornada/configuracion">Configuración</Link>.</p>}

      <section className="tarjeta periodo">
        <div className="periodo-mes">
          <button className="btn-sec" onClick={() => setYm(moverMes(ym, -1))} aria-label="Mes anterior"><ChevronLeft size={18} aria-hidden="true" /></button>
          <b>{cap(nombreMes(ym))}</b>
          <button className="btn-sec" onClick={() => setYm(moverMes(ym, 1))} aria-label="Mes siguiente"><ChevronRight size={18} aria-hidden="true" /></button>
        </div>
        <div className="segmentado azul">
          {[['q1', '1ª quincena'], ['q2', '2ª quincena'], ['mes', 'Mes']].map(([k, l]) => (
            <button key={k} className={tipo === k ? 'activo' : ''} onClick={() => setTipo(k)}>{l}</button>
          ))}
        </div>
        <small className="tenue">Del {fechaLarga(rango.desde)} al {fechaLarga(rango.hasta)}</small>
        <p className="aviso-suave">Este periodo se paga en {colillas.length > 1 ? 'las colillas' : 'la colilla'} del <b>{colillas.map(fechaLarga).join(' y ')}</b>.</p>
        <div className="periodo-acciones">
          <button className="btn" onClick={() => setVerResumen(true)} disabled={!res}><ClipboardList size={18} aria-hidden="true" /> Resumen</button>
          <button className="btn-sec" onClick={exportar} disabled={!res || turnos.loading || cfg.loading || exportando}>{exportando ? <span className="giro" aria-hidden="true" /> : <FileDown size={18} aria-hidden="true" />} Exportar PDF</button>
        </div>
        {errorPdf && <p className="error">{errorPdf}</p>}
      </section>

      {(turnos.error || cfg.error) && <p className="error">{turnos.error || cfg.error}</p>}
      {turnos.loading || cfg.loading ? <Cargando cifras={4} /> : res && (
        <>
          <div className="kpis kpis-4">
            <div className="tarjeta kpi"><span className="tenue">Horas contadas</span><strong>{horas(res.tot.contadas)}</strong><small>{res.tot.turnos} turnos</small></div>
            <div className="tarjeta kpi"><span className="tenue">Horas extra</span><strong className={res.tot.extra ? 'naranja' : ''}>{horas(res.tot.extra)}</strong><small>Más de {horasTexto(vigente(nomina.parametros, 'horas_dia', rango.desde) * 60)} h por turno</small></div>
            <div className="tarjeta kpi"><span className="tenue">Horas nocturnas</span><strong>{horas(res.tot.nocturnas)}</strong><small>Ordinarias y extra</small></div>
            <div className="tarjeta kpi"><span className="tenue">Domingos y festivos</span><strong>{horas(res.tot.dominicales)}</strong><small>Ordinarias y extra</small></div>
          </div>

          {res.faltan.length > 0 && <p className="aviso">Faltan valores en <Link to="/jornada/configuracion">Configuración</Link>: {res.faltan.join(', ')}.</p>}
          {avisos.length > 0 && (
            <ul className="aviso avisos-nomina">
              {avisos.map((a) => <li key={a.tipo + a.dia}><TriangleAlert size={16} aria-hidden="true" /> <span><b>{fechaLarga(a.dia)}:</b> {a.texto}</span></li>)}
            </ul>
          )}

          <section className={'tarjeta clara pago-tarjeta' + (verPago ? ' abierta' : '')}>
            <button type="button" className="pago-cabeza" onClick={() => setVerPago(!verPago)} aria-expanded={verPago} aria-controls="pago-detalle">
              <span className="accion-icono verde"><Banknote size={22} aria-hidden="true" /></span>
              <span className="pago-titulo"><b>Pago estimado</b><small className="tenue">Neto, {colillas.length > 1 ? 'colillas' : 'colilla'} del {colillas.map(fechaLarga).join(' y ')}</small></span>
              {conSalario && <span className="pago-neto"><strong><Valor v={res.pago.neto} /></strong></span>}
              <ChevronDown size={20} className="flecha" aria-hidden="true" />
            </button>
            <small className="tenue">Estimación, no es liquidación oficial.</small>
            {res.porDefinir.length > 0 && <p className="aviso-suave">El pago es un rango porque falta saber si hubo día compensatorio: {res.porDefinir.map((t) => fechaLarga(t.dia)).join(', ')}. Indíquelo abajo, en Turnos por día.</p>}
            {verPago && <div id="pago-detalle" className="pago-detalle">
              <TablaPago e={res} onAjustar={tipo === 'mes' ? null : setAjuste} />
              {tipo !== 'mes' && <small className="tenue">Toque un ingreso o descuento para cambiarlo solo en esta quincena.</small>}
            </div>}
          </section>

          <Plegable id="jornada-dias" titulo="Turnos por día" Icono={CalendarDays} cuenta={`${res.tot.turnos} turnos`}>
            <TablaDias e={res} onEditar={setForm} onCambio={recargar} />
          </Plegable>

          {tipo !== 'mes' && conSalario && (
            <Plegable id="jornada-comparar" titulo="Comparar con colilla" Icono={Scale} abierta={false}>
              <CompararColilla e={res} quincena={quincenas[0]} />
            </Plegable>
          )}
        </>
      )}

      {form && <FormTurno turno={form} turnos={opciones.turnos} opciones={opciones} onClose={() => setForm(null)} onSaved={() => { setForm(null); recargar(); avisar('Turno guardado') }} />}
      {verResumen && res && <Resumen e={res} titulo={tituloPeriodo(ym, tipo)} colillas={colillas} onClose={() => setVerResumen(false)} />}
      {ajuste && <FormAjuste concepto={ajuste} quincena={quincenas[0]} onClose={() => setAjuste(null)} onSaved={() => { setAjuste(null); cfg.reload() }} />}
    </div>
  )
}

function Resumen({ e, titulo, colillas, onClose }) {
  const [copiado, setCopiado] = useState(false)
  const texto = [`ESX · ${titulo}`, `Turnos: ${e.tot.turnos}`, `Horas contadas: ${horas(e.tot.contadas)}`, `Horas extra: ${horas(e.tot.extra)}`, '',
    `Pago estimado (colilla del ${colillas.map(fechaLarga).join(' y ')}):`,
    ...filasPago(e).map((f) => `${f.nombre}${f.min ? ` · ${horasTexto(f.min)} h × ${factorTexto(f.factores)}` : ''}: ${f.resta ? '−' : ''}${rangoTexto(f.valor)}`),
    '', 'Estimación, no es liquidación oficial.'].join('\n')
  const copiar = async () => { try { await navigator.clipboard.writeText(texto); setCopiado(true); setTimeout(() => setCopiado(false), 2000) } catch { /* sin permiso */ } }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <div className="tarjeta modal resumen-periodo" onClick={(ev) => ev.stopPropagation()}>
        <h3>Resumen · {titulo}</h3>
        <p className="tenue">{e.tot.turnos} turnos, {horas(e.tot.contadas)} contadas, {horas(e.tot.extra)} extra.</p>
        <TablaPago e={e} />
        <small className="tenue">Estimación, no es liquidación oficial.</small>
        <div className="fila-fin"><button type="button" className="btn-sec" onClick={copiar}>{copiado ? 'Copiado' : 'Copiar resumen'}</button><button type="button" className="btn" onClick={onClose}>Cerrar</button></div>
      </div>
    </div>
  )
}
