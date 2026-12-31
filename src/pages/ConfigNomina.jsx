import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CalendarClock, Coins, Pencil, Plus, Scale, Trash2, Wallet, X } from 'lucide-react'
import { borrarParametro, getNomina, guardarConcepto, guardarConfigLaboral, guardarParametro } from '../lib/data'
import { useAsync } from '../lib/useAsync'
import { useGuardar, BotonGuardar } from '../lib/guardar'
import Cargando from '../lib/Cargando'
import Plegable from '../lib/Plegable'
import InputMonto from '../lib/InputMonto'
import CampoFecha from '../lib/CampoFecha'
import CampoHora from '../lib/CampoHora'
import { fechaLarga, hoyCO, money } from '../lib/format'
import { PARAMETROS, desdeSugerido, historialConcepto, opcionesDe, quincenaDeFecha, sumarQuincenas, turnoValido, versionVigente, vigente } from '../lib/nomina'
import { quincenaTexto, turnoTexto } from '../lib/nominaTexto'

// Configuración de la nómina: ingresos y descuentos, valores con fecha de vigencia, turnos y reglas de cálculo.
const APLICA = { cada: 'Cada quincena', q1: 'Solo la 1ª del mes', q2: 'Solo la 2ª del mes', elegidas: 'Solo quincenas elegidas' }

export default function ConfigNomina() {
  const cfg = useAsync(getNomina, [], 'nomina')
  const [concepto, setConcepto] = useState(null)
  const [parametro, setParametro] = useState(null)
  const listo = () => { setConcepto(null); setParametro(null); cfg.reload() }
  return (
    <div className="pagina jornada config-nomina">
      <div className="titulo-fila"><h2>Configuración de jornada</h2><Link className="btn-sec" to="/jornada"><ArrowLeft size={18} aria-hidden="true" /> Jornada</Link></div>
      {cfg.error && <p className="error">{cfg.error}</p>}
      {cfg.loading ? <Cargando /> : cfg.data && (
        <>
          <Plegable id="nomina-conceptos" titulo="Ingresos y descuentos" Icono={Wallet}>
            <p className="tenue">Escriba cada valor una vez. La app lo usa en todas las quincenas hasta que lo cambie.</p>
            <ul className="lista lista-conceptos-nomina">{cfg.data.conceptos.map((c) => <Concepto key={c.id} c={c} onEditar={() => setConcepto(c)} />)}</ul>
            <button type="button" className="btn-sec" onClick={() => setConcepto({})}><Plus size={18} aria-hidden="true" /> Agregar concepto</button>
          </Plegable>
          <Plegable id="nomina-valores" titulo="Salario y valores" Icono={Coins}>
            <p className="tenue">Cada valor rige desde la fecha que usted elija. Los días anteriores conservan el que tenían.</p>
            <ul className="lista">
              {PARAMETROS.map((p) => {
                const sig = cfg.data.parametros.filter((x) => x.clave === p[0] && x.desde > hoyCO()).sort((a, b) => (a.desde < b.desde ? -1 : 1))[0]
                const v = vigente(cfg.data.parametros, p[0], hoyCO())
                return <li key={p[0]}><span>{p[1]}{sig && <><br /><small className="tenue">Desde el {fechaLarga(sig.desde)}: {conUnidad(sig.valor, p[2])}</small></>}</span>
                  <b className="al-final">{v == null ? 'Sin configurar' : conUnidad(v, p[2])}</b>
                  <button type="button" className="btn-icono" onClick={() => setParametro(p)} aria-label={`Cambiar ${p[1]}`}><Pencil size={16} aria-hidden="true" /></button></li>
              })}
            </ul>
          </Plegable>
          <Turnos opciones={cfg.data.opciones} onCambio={cfg.reload} />
          <Reglas datos={cfg.data} onCambio={cfg.reload} />
          <small className="tenue">Estimación, no es liquidación oficial.</small>
        </>
      )}
      {concepto && <FormConcepto concepto={concepto} onClose={() => setConcepto(null)} onSaved={listo} />}
      {parametro && <FormParametro parametro={parametro} filas={cfg.data.parametros.filter((x) => x.clave === parametro[0])} onClose={() => setParametro(null)} onCambio={cfg.reload} onSaved={listo} />}
    </div>
  )
}

const conUnidad = (v, unidad) => (unidad === 'pesos' ? money(v) : unidad === 'hora' ? `${v}:00` : `${Number(v).toLocaleString('es-CO')} ${{ horas: 'h' }[unidad] ?? unidad}`)

// ---------- Ingresos y descuentos ----------
function Concepto({ c, onEditar }) {
  const v = versionVigente(c, quincenaDeFecha(hoyCO())) ?? c.versiones[0]
  const historial = historialConcepto(c)
  const configurado = v?.valor != null
  const detalle = [c.tipo === 'ingreso' ? 'Ingreso' : 'Descuento', configurado && (v.aplica === 'elegidas' ? v.quincenas.map(quincenaTexto).join(', ') : APLICA[v.aplica]), configurado && c.tipo === 'ingreso' && (v.suma_base ? 'suma a salud y pensión' : 'no suma a salud y pensión')].filter(Boolean).join(' · ')
  return (
    <li>
      <div className="concepto-info">
        <span>{c.nombre}{configurado && !v.activo && <span className="chip">Inactivo</span>}</span>
        <small className="tenue">{detalle}</small>
        {historial.length > 0 && (
          <details><summary>Historial</summary>
            <ul className="historial">{historial.map((h) => (
              <li key={h.id}><b>{h.activo ? money(h.valor) : 'Desactivado'}</b> <small>{h.reemplazada ? `desde la ${quincenaTexto(h.desde)}, reemplazado por un cambio posterior` : `desde la ${quincenaTexto(h.desde)} ${h.hasta ? `hasta la ${quincenaTexto(h.hasta)}` : 'en adelante'}`}</small></li>
            ))}</ul>
          </details>
        )}
      </div>
      <b className="al-final">{configurado ? money(v.valor) : 'Sin configurar'}</b>
      <button type="button" className="btn-icono" onClick={onEditar} aria-label={`Cambiar ${c.nombre}`}><Pencil size={16} aria-hidden="true" /></button>
    </li>
  )
}

function FormConcepto({ concepto, onClose, onSaved }) {
  const actual = quincenaDeFecha(hoyCO())
  const previa = concepto.id ? [...concepto.versiones].sort((a, b) => a.id - b.id).at(-1) : null
  const [f, setF] = useState({ nombre: concepto.nombre ?? '', tipo: concepto.tipo ?? 'ingreso', valor: previa?.valor ?? '', suma_base: previa?.suma_base ?? (previa ? null : false), aplica: previa?.aplica ?? (previa ? '' : 'cada'), quincenas: previa?.quincenas ?? [], activo: previa?.activo ?? true })
  const [desde, setDesde] = useState(null) // null = todavía no se pregunta desde cuándo
  const { ocupado, error, setError, guardar } = useGuardar()
  const cambiar = (x) => setF((y) => ({ ...y, ...x }))
  const opciones = Array.from({ length: 36 }, (_, i) => sumarQuincenas(actual, i - 12))
  const seguir = (e) => {
    e.preventDefault(); setError('')
    if (!f.nombre.trim()) return setError('Escriba el nombre del concepto.')
    if (f.valor === '' || !(Number(f.valor) >= 0)) return setError('Escriba el valor en pesos.')
    if (f.tipo === 'ingreso' && f.suma_base == null) return setError('Elija si suma a salud y pensión.')
    if (!f.aplica) return setError('Elija cuándo se aplica.')
    if (f.aplica === 'elegidas' && !f.quincenas.length) return setError('Elija al menos una quincena.')
    if (desde == null) return setDesde(desdeSugerido(actual, f.aplica, f.quincenas, previa?.quincenas))
    const fuera = f.aplica === 'elegidas' && f.quincenas.find((q) => q < desde && !(previa?.quincenas ?? []).includes(q))
    if (fuera) return setError(`Eligió la ${quincenaTexto(fuera)}: el cambio debe aplicar desde esa quincena o antes.`)
    guardar(async () => {
      await guardarConcepto({ id: concepto.id, nombre: f.nombre, tipo: f.tipo, version: { desde, valor: Math.round(Number(f.valor)), suma_base: f.tipo === 'ingreso' && f.suma_base, aplica: f.aplica, quincenas: f.aplica === 'elegidas' ? f.quincenas : [], activo: f.activo } })
        .catch((err) => { throw new Error(err.message.includes('nomina_conceptos_nombre') ? 'Ya hay un concepto con ese nombre.' : err.message) })
      onSaved()
    }, 'Concepto guardado')
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={seguir}>
        <h3>{concepto.id ? concepto.nombre : 'Agregar concepto'}</h3>
        {desde == null ? (
          <>
            <label>Nombre<input value={f.nombre} maxLength={40} onChange={(e) => cambiar({ nombre: e.target.value })} /></label>
            {!concepto.id && <div className="segmentado azul">{[['ingreso', 'Ingreso'], ['descuento', 'Descuento']].map(([k, l]) => <button key={k} type="button" className={f.tipo === k ? 'activo' : ''} aria-pressed={f.tipo === k} onClick={() => cambiar({ tipo: k })}>{l}</button>)}</div>}
            <label>Valor en pesos<InputMonto className="input-monto" min={0} value={f.valor} onChange={(e) => cambiar({ valor: e.target.value })} /></label>
            {f.tipo === 'ingreso' && <label>Suma a salud y pensión
              <select value={f.suma_base == null ? '' : f.suma_base ? 'si' : 'no'} onChange={(e) => cambiar({ suma_base: e.target.value === '' ? null : e.target.value === 'si' })}>{f.suma_base == null && <option value="">Elija</option>}<option value="si">Sí</option><option value="no">No</option></select></label>}
            <label>Se aplica
              <select value={f.aplica} onChange={(e) => cambiar({ aplica: e.target.value })}>{!f.aplica && <option value="">Elija</option>}{Object.entries(APLICA).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            {f.aplica === 'elegidas' && <div className="campo">
              <span className="campo-titulo">Quincenas, por los días trabajados</span>
              <div className="chips">{[...f.quincenas].sort().map((q) => <button key={q} type="button" className="chip-opcion activo" onClick={() => cambiar({ quincenas: f.quincenas.filter((x) => x !== q) })} aria-label={`Quitar ${quincenaTexto(q)}`}>{quincenaTexto(q)} <X size={14} aria-hidden="true" /></button>)}</div>
              <select value="" aria-label="Agregar quincena" onChange={(e) => cambiar({ quincenas: [...f.quincenas, e.target.value] })}><option value="">Agregar quincena</option>{opciones.filter((q) => !f.quincenas.includes(q)).map((q) => <option key={q} value={q}>{quincenaTexto(q)}</option>)}</select>
            </div>}
            <label className="check"><input type="checkbox" checked={f.activo} onChange={(e) => cambiar({ activo: e.target.checked })} /> Activo</label>
          </>
        ) : (
          <label>¿Desde qué quincena aplica?
            <select value={desde} onChange={(e) => setDesde(e.target.value)} autoFocus>{[...new Set([desde, ...opciones])].sort().map((q) => <option key={q} value={q}>{quincenaTexto(q)}{q === actual ? ' (actual)' : ''}</option>)}</select>
            <small className="tenue">{f.activo ? `${money(f.valor)} rige desde esa quincena en adelante.` : 'El concepto deja de aplicarse desde esa quincena.'} Las anteriores conservan el valor que tenían.</small>
          </label>
        )}
        {error && <p className="error">{error}</p>}
        <div className="fila-fin">
          <button type="button" className="btn-sec" onClick={desde == null ? onClose : () => { setDesde(null); setError('') }}>{desde == null ? 'Cancelar' : 'Volver'}</button>
          <BotonGuardar ocupado={ocupado}>{desde == null ? 'Guardar' : 'Confirmar'}</BotonGuardar>
        </div>
      </form>
    </div>
  )
}

// ---------- Valores con fecha de vigencia ----------
function FormParametro({ parametro: [clave, nombre, unidad], filas, onClose, onCambio, onSaved }) {
  const [valor, setValor] = useState(vigente(filas, clave, hoyCO()) ?? '')
  const [desde, setDesde] = useState(hoyCO())
  const { ocupado, error, guardar } = useGuardar()
  const enviar = (e) => {
    e.preventDefault()
    guardar(async () => {
      const n = Number(String(valor).replace(',', '.'))
      if (valor === '' || !(n >= 0)) throw new Error('Escriba un valor válido.')
      if (clave === 'divisor' && !n) throw new Error('El divisor debe ser mayor que cero.')
      if (unidad === 'hora' && !(Number.isInteger(n) && n <= 23)) throw new Error('Escriba una hora en punto, de 0 a 23.')
      if (unidad === 'min' && !(Number.isInteger(n) && n >= 1 && n <= 60)) throw new Error('Escriba entre 1 y 60 minutos.')
      if (clave === 'horas_dia' && !(n > 0 && n <= 24)) throw new Error('Escriba entre 1 y 24 horas.')
      if (unidad === '%' && n > 300) throw new Error('El porcentaje es demasiado alto.')
      if (!desde) throw new Error('Escriba la fecha en formato dd/mm/aaaa.')
      await guardarParametro({ clave, valor: n, desde }); onSaved()
    }, 'Valor guardado')
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={enviar}>
        <h3>{nombre}</h3>
        <label>Valor{unidad !== 'pesos' && ` (${unidad === 'hora' ? 'hora, de 0 a 23' : unidad})`}
          {unidad === 'pesos' ? <InputMonto className="input-monto" min={0} value={valor} onChange={(e) => setValor(e.target.value)} /> : <input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />}
        </label>
        <div className="campo"><span className="campo-titulo">Rige desde</span><CampoFecha etiqueta="Rige desde" valor={desde} onChange={setDesde} /></div>
        {unidad === 'pesos' || clave === 'salud' || clave === 'pension' ? <small className="tenue">En cada quincena se usa el valor vigente el primer día.</small> : null}
        <ul className="historial">
          {[...filas].sort((a, b) => (a.desde < b.desde ? 1 : -1)).map((x) => (
            <li key={x.id}><b>{conUnidad(x.valor, unidad)}</b> <small>desde el {fechaLarga(x.desde)}</small>
              {filas.length > 1 && <button type="button" className="btn-icono" disabled={ocupado} onClick={() => window.confirm('¿Quitar este valor? Las quincenas que lo usaban pasarán a usar el anterior.') && guardar(async () => { await borrarParametro(x.id); await onCambio() }, 'Valor quitado')} aria-label={`Quitar el valor del ${fechaLarga(x.desde)}`}><Trash2 size={16} aria-hidden="true" /></button>}</li>
          ))}
        </ul>
        {error && <p className="error">{error}</p>}
        <div className="fila-fin"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><BotonGuardar ocupado={ocupado}>Guardar</BotonGuardar></div>
      </form>
    </div>
  )
}

// ---------- Turnos ----------
function Turnos({ opciones, onCambio }) {
  const op = opcionesDe(opciones)
  const [ini, setIni] = useState('09:00'), [fin, setFin] = useState('18:00')
  const { ocupado, error, setError, guardar } = useGuardar()
  const poner = (turnos) => guardar(async () => { await guardarConfigLaboral({ nomina: { ...opciones, turnos } }); await onCambio() }, 'Turnos guardados')
  const agregar = () => {
    const t = `${ini}-${fin}`
    if (!turnoValido(t)) return setError('El turno no puede empezar y terminar a la misma hora.')
    if (op.turnos.includes(t)) return setError('Ese turno ya está en la lista.')
    poner([...op.turnos, t])
  }
  return (
    <Plegable id="nomina-turnos" titulo="Turnos" Icono={CalendarClock} abierta={false}>
      <p className="tenue">La app sugiere uno de estos según las marcas. En cada día puede corregirlo.</p>
      <div className="chips">{op.turnos.map((t) => <button key={t} type="button" className="chip-opcion" disabled={ocupado || op.turnos.length === 1} onClick={() => poner(op.turnos.filter((x) => x !== t))} aria-label={`Quitar turno de ${turnoTexto(t)}`}>{turnoTexto(t)} <X size={14} aria-hidden="true" /></button>)}</div>
      <div className="fila turno-nuevo"><CampoHora etiqueta="Inicio" valor={ini} onChange={setIni} /><CampoHora etiqueta="Fin" valor={fin} onChange={setFin} /><button type="button" className="btn-sec" onClick={agregar} disabled={ocupado}><Plus size={18} aria-hidden="true" /> Agregar turno</button></div>
      {error && <p className="error">{error}</p>}
    </Plegable>
  )
}

// ---------- Reglas ----------
function Reglas({ datos, onCambio }) {
  const op = opcionesDe(datos.opciones)
  const [festivo, setFestivo] = useState('')
  const { ocupado, error, guardar } = useGuardar()
  const enviar = (cambios) => guardar(async () => { await guardarConfigLaboral(cambios); await onCambio() }, 'Regla guardada')
  const poner = (x) => enviar({ nomina: { ...datos.opciones, ...x } })
  const lista = (clave) => op[clave].map((d) => <button key={d} type="button" className="chip-opcion" disabled={ocupado} onClick={() => poner({ [clave]: op[clave].filter((x) => x !== d) })} aria-label={`Quitar ${fechaLarga(d)}`}>{fechaLarga(d)}{clave === 'festivos_quitados' && ' (no es festivo)'} <X size={14} aria-hidden="true" /></button>)
  const agregarFestivo = (clave) => { if (!op[clave].includes(festivo)) poner({ [clave]: [...op[clave], festivo] }) }
  return (
    <Plegable id="nomina-reglas" titulo="Reglas de cálculo" Icono={Scale} abierta={false}>
      <div className="stack">
        <label>Recargo de domingo o festivo<select value={op.dominical} disabled={ocupado} onChange={(e) => poner({ dominical: e.target.value })}><option value="inicio">Según el día en que empieza el turno</option><option value="calendario">Según la hora: se separa a medianoche</option></select></label>
        <label>Nocturna en domingo o festivo<select value={op.factores} disabled={ocupado} onChange={(e) => poner({ factores: e.target.value })}><option value="empresa">Según la empresa (1,20 y 2,20)</option><option value="ley">Según la ley (1,25 y 2,25)</option></select>
          <small className="tenue">Factores con el recargo dominical del 90 %. Suben con él.</small></label>
        <label className="check"><input type="checkbox" checked={op.descontar_tarde} disabled={ocupado} onChange={(e) => poner({ descontar_tarde: e.target.checked })} /> Descontar los minutos de llegada tarde y de salida antes del fin del turno</label>
        <label className="check"><input type="checkbox" checked={op.ley_domingos} disabled={ocupado} onChange={(e) => poner({ ley_domingos: e.target.checked })} /> Horas ley: incluir domingos con compensatorio</label>
        <small className="tenue">Horas ley es una regla por confirmar con nómina.</small>
        <label>Las horas de una quincena se pagan<select value={datos.desfase} disabled={ocupado} onChange={(e) => enviar({ desfase_pago: Number(e.target.value) })}><option value={0}>En la misma quincena</option><option value={1}>En la quincena siguiente</option><option value={2}>Dos quincenas después</option></select></label>
        <div className="campo">
          <span className="campo-titulo">Festivos: la app ya trae los de Colombia. Agregue o quite uno si hace falta.</span>
          <div className="chips">{lista('festivos_agregados')}{lista('festivos_quitados')}</div>
          <div className="fila"><CampoFecha etiqueta="Fecha del festivo" valor={festivo} onChange={setFestivo} />
            <button type="button" className="btn-sec" disabled={!festivo || ocupado} onClick={() => agregarFestivo('festivos_agregados')}>Es festivo</button>
            <button type="button" className="btn-sec" disabled={!festivo || ocupado} onClick={() => agregarFestivo('festivos_quitados')}>No es festivo</button></div>
        </div>
        {error && <p className="error">{error}</p>}
      </div>
    </Plegable>
  )
}
