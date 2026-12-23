import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { getConfigLaboral, getMarcaciones } from '../lib/data'
import { useAsync } from '../lib/useAsync'
import { money, hoyCO } from '../lib/format'
import InputMonto from '../lib/InputMonto'
import Markdown from '../lib/Markdown'
import { cap } from '../lib/etiquetas'
import { configPorDefecto, jornadaSemanal, rangoPeriodo, resumenPeriodo, quincenaPagada, moverQuincena, nombreQuincena } from '../lib/laboral'
import { extraerTextoPDF, parsearColilla, clasificar, compararColilla, datosParaIA, TIPOS_CONCEPTO, ES_HORAS, nombreTipo } from '../lib/colilla'

// Comparar colilla de pago:
// 1) se lee el PDF en el dispositivo (no se sube ni se guarda),
// 2) el usuario confirma o corrige los conceptos,
// 3) el código compara con la ley y con las marcaciones,
// 4) opcionalmente, con consentimiento, la IA explica los resultados con datos anonimizados.
const DEDUCCIONES = ['salud', 'pension', 'otra_deduccion']
const ddmmaaaa = (f) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : '')
const claveQ = (q) => `${q.ym}|${q.tipo}`
const deClave = (k) => { const [ym, tipo] = k.split('|'); return { ym, tipo } }
const deDdmm = (t) => { const m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : '' }

export default function Colilla() {
  const cfg = useAsync(getConfigLaboral)
  const config = { ...configPorDefecto, ...(cfg.data || {}) }
  const [params] = useSearchParams()
  const fechaInicial = /^\d{4}-\d{2}-\d{2}$/.test(params.get('fecha') || '') ? params.get('fecha') : hoyCO()
  const [paso, setPaso] = useState('subir') // subir | revisar | resultado
  const [leyendo, setLeyendo] = useState(false)
  const [error, setError] = useState('')
  const [conceptos, setConceptos] = useState([])
  const [fechaTxt, setFechaTxt] = useState(ddmmaaaa(fechaInicial))
  const [qElegida, setQElegida] = useState(null) // quincena de las horas, si el usuario la cambia
  const [salario, setSalario] = useState('')
  const [neto, setNeto] = useState('')
  const [cmp, setCmp] = useState(null)
  const [avisoSalario, setAvisoSalario] = useState('')
  const [infoQ, setInfoQ] = useState(null)

  const fecha = deDdmm(fechaTxt)
  const desfase = config.desfase_pago ?? 1
  // Quincena cuyas horas paga esta colilla (según el desfase de la Configuración), salvo que el usuario elija otra.
  const qHoras = qElegida ? deClave(qElegida) : fecha ? quincenaPagada(fecha, desfase) : null
  const opcionesQ = fecha ? [0, 1, 2].map((n) => quincenaPagada(fecha, n)).concat([moverQuincena(quincenaPagada(fecha, 2), -1)]) : []
  const rangoHoras = qHoras ? rangoPeriodo(qHoras.ym, qHoras.tipo) : null
  const salarioMensual = Number(salario) || Number(config.salario_base) || 0
  const vh = salarioMensual && fecha ? salarioMensual / (jornadaSemanal(config, fecha) * 5) : 0

  const leerPDF = async (e) => {
    const archivo = e.target.files?.[0]
    e.target.value = ''
    if (!archivo) return
    if (archivo.type !== 'application/pdf') return setError('Por ahora solo se pueden leer colillas en PDF. Para una foto, use "Ingresar a Mano".')
    if (archivo.size > 5e6) return setError('El archivo es muy grande (máximo 5 MB).')
    setError(''); setLeyendo(true)
    try {
      const lineas = await extraerTextoPDF(archivo)
      const p = parsearColilla(lineas)
      if (!p.conceptos.length) throw new Error('No se encontraron conceptos en el PDF. Puede ser un PDF escaneado (imagen). Use "Ingresar a Mano".')
      const f = p.fecha || hoyCO()
      setFechaTxt(ddmmaaaa(f))
      setQElegida(null)
      const sal = p.conceptos.find((c) => /SALARIO|SUELDO/.test(c.nombre) && c.cantidad)
      // El salario de la colilla manda (es lo que la empresa liquida); si difiere de Configuración, se avisa.
      const mensualColilla = sal ? Math.round(sal.valor * 30 / sal.cantidad) : 0
      const mensual = mensualColilla || Number(config.salario_base) || 0
      setSalario(String(mensual || ''))
      setAvisoSalario(mensualColilla && config.salario_base && Math.abs(mensualColilla - config.salario_base) > 100
        ? `El salario de la colilla (${money(mensualColilla)} al mes) es distinto al de su Configuración (${money(config.salario_base)}). Se usa el de la colilla; puede cambiarlo abajo.` : '')
      setNeto(p.neto != null ? String(p.neto) : '')
      const v = mensual / (jornadaSemanal(config, f) * 5)
      setConceptos(p.conceptos.map((c, i) => ({ id: i, nombre: c.nombre, cantidad: c.cantidad ?? '', valor: c.valor, categoria: clasificar(c, v, f) })))
      setPaso('revisar')
    } catch (err) { setError(err.message) }
    setLeyendo(false)
  }

  const aMano = () => {
    setConceptos([
      { id: 1, nombre: 'Salario', cantidad: 15, valor: Math.round((Number(config.salario_base) || 0) / 2), categoria: 'salario' },
      { id: 2, nombre: 'Auxilio de transporte', cantidad: 15, valor: 0, categoria: 'auxilio' },
      { id: 3, nombre: 'Aporte salud', cantidad: '', valor: 0, categoria: 'salud' },
      { id: 4, nombre: 'Aporte pensión', cantidad: '', valor: 0, categoria: 'pension' },
    ])
    setSalario(String(config.salario_base || ''))
    setPaso('revisar')
  }

  const cambiar = (id, campo, valor) => setConceptos((cs) => cs.map((c) => (c.id === id ? { ...c, [campo]: valor } : c)))
  const agregar = () => setConceptos((cs) => [...cs, { id: Date.now(), nombre: '', cantidad: '', valor: 0, categoria: 'extra_diu' }])
  const quitar = (id) => setConceptos((cs) => cs.filter((c) => c.id !== id))

  const comparar = async () => {
    setError('')
    if (!fecha) return setError('Escriba la fecha de la nómina en formato dd/mm/aaaa.')
    if (!salarioMensual) return setError('Escriba el salario mensual.')
    let horasApp = null
    try {
      const turnos = await getMarcaciones(rangoHoras.desde, rangoHoras.hasta)
      const r = resumenPeriodo(turnos, config, { ...rangoHoras, tipo: qHoras.tipo })
      if (r.filas.length) horasApp = r.tot.min
    } catch { /* sin marcaciones: se compara solo contra la ley */ }
    setCmp(compararColilla({
      conceptos: conceptos.map((c) => ({ ...c, cantidad: c.cantidad === '' ? null : Number(c.cantidad), valor: Number(c.valor) || 0 })),
      salarioMensual, jornadaSemanal: jornadaSemanal(config, fecha), fecha, neto: neto === '' ? null : Number(neto), horasApp,
      auxilioActivo: config.auxilio_transporte,
    }))
    setInfoQ({ fecha, q: qHoras, rango: rangoHoras })
    setPaso('resultado')
    window.scrollTo(0, 0)
  }

  return (
    <div className="pagina jornada colilla">
      <div className="titulo-fila">
        <h2>Comparar Colilla de Pago</h2>
        <Link className="btn-sec" to="/jornada">‹ Jornada</Link>
      </div>

      <ol className="pasos">
        {[['subir', 'Subir'], ['revisar', 'Revisar'], ['resultado', 'Resultado']].map(([k, l], i) => (
          <li key={k} className={paso === k ? 'activo' : ['subir', 'revisar', 'resultado'].indexOf(paso) > i ? 'hecho' : ''}><span>{i + 1}</span>{l}</li>
        ))}
      </ol>

      {paso === 'subir' && (
        <section className="tarjeta subir-colilla">
          <p>Suba el PDF de su colilla. Se lee en este dispositivo: <b>no se sube a internet ni se guarda</b>. Luego podrá revisar los valores antes de comparar.</p>
          <label className={'zona-archivo' + (leyendo ? ' leyendo' : '')}>
            <input type="file" accept="application/pdf" onChange={leerPDF} disabled={leyendo} />
            <span className="zona-icono">🧾</span>
            <b>{leyendo ? 'Leyendo colilla…' : 'Seleccionar PDF'}</b>
            <small className="tenue">Colilla o desprendible de nómina (máx. 5 MB)</small>
          </label>
          <button className="btn-sec" onClick={aMano}>✍️ Ingresar a Mano</button>
          <small className="tenue">¿Tiene una foto? Por ahora ingrese los valores a mano. La comparación usa su salario y las reglas vigentes en Colombia.</small>
        </section>
      )}

      {paso === 'revisar' && (
        <>
          <section className="tarjeta">
            <h3>1. Revise los Datos Leídos</h3>
            <p className="tenue">Corrija cualquier valor o el tipo de concepto si no coincide con su colilla.</p>
            <div className="grid-config">
              <label>Fecha de la Nómina<input inputMode="numeric" placeholder="dd/mm/aaaa" value={fechaTxt} maxLength={10} onChange={(e) => {
                const d = e.target.value.replace(/\D/g, '').slice(0, 8)
                setFechaTxt(d.length > 4 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}` : d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d)
              }} /></label>
              <label>Horas que paga esta colilla
                <select value={qHoras ? claveQ(qHoras) : ''} onChange={(e) => setQElegida(e.target.value)} disabled={!fecha}>
                  {opcionesQ.map((q) => { const r = rangoPeriodo(q.ym, q.tipo); return <option key={claveQ(q)} value={claveQ(q)}>{cap(nombreQuincena(q))} ({ddmmaaaa(r.desde).slice(0, 5)} al {ddmmaaaa(r.hasta).slice(0, 5)})</option> })}
                </select>
              </label>
              <label>Salario Mensual<InputMonto className="input-monto" value={salario} onChange={(e) => setSalario(e.target.value)} /></label>
              <label>Neto Pagado (según colilla)<InputMonto className="input-monto" value={neto} onChange={(e) => setNeto(e.target.value)} /></label>
            </div>
            {qHoras && <p className="aviso-suave">📅 La colilla del <b>{fechaTxt}</b> paga las horas extra y recargos de la <b>{nombreQuincena(qHoras)}</b> ({ddmmaaaa(rangoHoras.desde)} al {ddmmaaaa(rangoHoras.hasta)}). Con esas marcaciones se comparan las horas.</p>}
            {avisoSalario && <p className="aviso">{avisoSalario}</p>}
            {vh > 0 && <small className="tenue">Valor hora ordinaria: {money(Math.round(vh))} (salario ÷ {jornadaSemanal(config, fecha) * 5} h).</small>}
          </section>

          <section className="tarjeta">
            <h3>2. Conceptos</h3>
            <ul className="lista-conceptos">
              {conceptos.map((c) => (
                <li key={c.id} className={'concepto ' + (DEDUCCIONES.includes(c.categoria) ? 'deduccion' : 'devengado')}>
                  <input className="concepto-nombre" value={c.nombre} onChange={(e) => cambiar(c.id, 'nombre', e.target.value)} placeholder="Concepto" aria-label="Concepto" />
                  <select value={c.categoria} onChange={(e) => cambiar(c.id, 'categoria', e.target.value)} aria-label="Tipo">
                    {TIPOS_CONCEPTO.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                  <label className="concepto-cant">{ES_HORAS(c.categoria) ? 'Horas' : c.categoria === 'otro' ? 'Cantidad' : 'Días'}
                    <input type="number" step="0.01" min="0" value={c.cantidad} onChange={(e) => cambiar(c.id, 'cantidad', e.target.value)} disabled={DEDUCCIONES.includes(c.categoria)} />
                  </label>
                  <label className="concepto-valor">Valor<InputMonto value={c.valor} onChange={(e) => cambiar(c.id, 'valor', e.target.value)} /></label>
                  <button type="button" className="btn-icono" onClick={() => quitar(c.id)} aria-label="Quitar concepto">✕</button>
                </li>
              ))}
            </ul>
            <button className="btn-sec" onClick={agregar}>＋ Agregar Concepto</button>
          </section>
          {error && <p className="error">{error}</p>}
          <div className="fila-fin">
            <button className="btn-sec" onClick={() => { setPaso('subir'); setConceptos([]) }}>Cancelar</button>
            <button className="btn" onClick={comparar}>Comparar con la Ley</button>
          </div>
        </>
      )}

      {paso === 'resultado' && cmp && <Resultado cmp={cmp} infoQ={infoQ} onVolver={() => setPaso('revisar')} />}
      {paso === 'subir' && error && <p className="error">{error}</p>}
    </div>
  )
}

function Resultado({ cmp, infoQ, onVolver }) {
  const [pregunta, setPregunta] = useState('')
  const [verDatos, setVerDatos] = useState(false)
  const [acepto, setAcepto] = useState(false)
  const [estado, setEstado] = useState('')
  const [respuesta, setRespuesta] = useState(null)
  const [error, setError] = useState('')
  const datos = datosParaIA(cmp, pregunta, infoQ ? `${nombreQuincena(infoQ.q)} (${ddmmaaaa(infoQ.rango.desde)} al ${ddmmaaaa(infoQ.rango.hasta)})` : null)
  const alertas = cmp.hallazgos.filter((h) => h.tipo === 'alerta')

  const pedirIA = async () => {
    setEstado('enviando'); setError('')
    try {
      const { data } = await supabase.auth.getSession()
      const r = await fetch('/api/asesor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ modo: 'colilla', datos }),
      })
      const j = await r.json().catch(() => ({ error: `Error ${r.status}` }))
      if (!r.ok) throw new Error(j.error)
      setRespuesta(j)
    } catch (e) { setError(e.message) }
    setEstado('')
  }

  return (
    <>
      {infoQ && <p className="aviso-suave">Colilla del <b>{ddmmaaaa(infoQ.fecha)}</b> · horas de la <b>{nombreQuincena(infoQ.q)}</b> ({ddmmaaaa(infoQ.rango.desde)} al {ddmmaaaa(infoQ.rango.hasta)})</p>}
      <section className={'tarjeta veredicto ' + (cmp.resumen.pagadoDeMenos > 0 ? 'con-alerta' : 'ok')}>
        {cmp.resumen.pagadoDeMenos > 0
          ? <><b>Posible pago de menos: {money(cmp.resumen.pagadoDeMenos)}</b><span>Hay {alertas.length} {alertas.length === 1 ? 'concepto' : 'conceptos'} por revisar.</span></>
          : <><b>✓ Los conceptos cuadran con la ley</b><span>{cmp.hallazgos.length ? 'Hay observaciones informativas abajo.' : 'No se encontraron diferencias.'}</span></>}
      </section>

      {cmp.hallazgos.length > 0 && (
        <section className="tarjeta">
          <h3>Hallazgos</h3>
          <ul className="hallazgos">
            {cmp.hallazgos.map((h, i) => (
              <li key={i} className={h.tipo}>
                <div className="hallazgo-cabeza"><b>{h.concepto}</b>{h.diferencia !== 0 && <span className={h.diferencia < 0 ? 'neg' : ''}>{h.diferencia < 0 ? '−' : '+'}{money(Math.abs(h.diferencia))}</span>}</div>
                <p>{h.detalle}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="tarjeta">
        <h3>Concepto por Concepto</h3>
        <ul className="lista-comparacion">
          {cmp.filas.map((f, i) => (
            <li key={i} className={'comp ' + f.estado}>
              <div className="comp-cabeza"><b>{f.nombre}</b><span className="chip">{nombreTipo(f.categoria)}</span></div>
              <div className="comp-datos">
                {f.cantidad != null && <span>{f.cantidad} {ES_HORAS(f.categoria) || f.categoria === 'otro' ? 'h' : 'días'}</span>}
                <span>Pagado <b>{money(f.valor)}</b></span>
                {f.esperado != null && <span>Ley <b>{money(f.esperado)}</b></span>}
                {f.pctPagado != null && <span>{f.pctPagado} %{f.pctLegal != null ? ` (ley ${f.pctLegal} %)` : ''}</span>}
              </div>
              {f.nota && <small className="tenue comp-nota">{f.nota}</small>}
              <span className="comp-estado">{f.estado === 'ok' ? '✓' : f.estado === 'menos' ? '▼' : f.estado === 'mas' ? '▲' : '·'}</span>
            </li>
          ))}
        </ul>
        <dl className="lista-pago">
          <div><dt>Total devengado</dt><dd>{money(cmp.totalDev)}</dd></div>
          <div><dt>Total deducciones</dt><dd className="neg">−{money(cmp.totalDed)}</dd></div>
          <div className="total"><dt>Neto calculado</dt><dd>{money(cmp.netoCalc)}</dd></div>
          {cmp.neto != null && <div><dt>Neto en la colilla</dt><dd>{money(cmp.neto)}</dd></div>}
        </dl>
      </section>

      {cmp.horas?.length > 0 && (
        <section className="tarjeta">
          <h3>Horas Pagadas vs. Marcaciones</h3>
          <p className="tenue">Horas que paga la colilla frente a las que suman sus marcaciones de {infoQ ? `la ${nombreQuincena(infoQ.q)}` : 'ese periodo'}. Si sus marcaciones suman más, puede faltar pago o la empresa puede usar otras fechas de corte.</p>
          <table className="tabla-recargos">
            <thead><tr><th>Tipo</th><th>Colilla</th><th>Marcaciones</th></tr></thead>
            <tbody>{cmp.horas.map((h) => <tr key={h.categoria} className={h.app - h.colilla >= 1 ? 'fila-alerta' : ''}><td>{h.nombre}</td><td>{h.colilla} h</td><td>{h.app} h</td></tr>)}</tbody>
          </table>
        </section>
      )}

      <section className="tarjeta">
        <h3>Explicación con IA ✨</h3>
        <p className="tenue">La IA explica los hallazgos, cita la norma y sugiere preguntas para nómina. Solo se envían los conceptos y las cifras: nunca su nombre, cédula, empresa, NIT ni cargo.</p>
        <label>Pregunta adicional (opcional)<input value={pregunta} maxLength={500} onChange={(e) => setPregunta(e.target.value)} placeholder="Ej. ¿Me deben pagar la hora de almuerzo?" /></label>
        <button type="button" className="enlace" onClick={() => setVerDatos(!verDatos)}>{verDatos ? 'Ocultar' : 'Ver'} los datos que se enviarán</button>
        {verDatos && <pre className="json">{JSON.stringify(datos, null, 2)}</pre>}
        <label className="check"><input type="checkbox" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} /> Autorizo el envío de estos datos a DeepSeek para este análisis.</label>
        <button className="btn" disabled={!acepto || estado === 'enviando'} onClick={pedirIA}>{estado === 'enviando' ? 'Analizando… (puede tardar unos 30 segundos)' : 'Pedir Explicación'}</button>
        {error && <p className="error">{error}</p>}
        {respuesta && <div className="respuesta-ia"><Markdown texto={respuesta.texto} />{respuesta.uso && <small className="tenue">Modelo {respuesta.modelo} · {respuesta.uso.total_tokens} tokens</small>}</div>}
      </section>

      <small className="tenue">Cálculo informativo según la ley colombiana vigente en la fecha de la nómina. No reemplaza la asesoría de un abogado laboral ni del Ministerio del Trabajo.</small>
      <div className="fila-fin"><button className="btn-sec" onClick={onVolver}>‹ Corregir Datos</button></div>
    </>
  )
}
