import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { getMarcaciones, getNomina, getTonoIA } from '../lib/data'
import { useAsync } from '../lib/useAsync'
import { money, hoyCO, ddmmaaaa, fechaLarga } from '../lib/format'
import InputMonto from '../lib/InputMonto'
import Markdown from '../lib/Markdown'
import { cap } from '../lib/etiquetas'
import { jornadaMaxima, rangoPeriodo, quincenaPagada, moverQuincena, nombreQuincena } from '../lib/laboral'
import { claveQuincena, estimarQuincena, horasParaColilla, rangoMarcaciones, vigente } from '../lib/nomina'
import { extraerTextoPDF, parsearColilla, clasificar, compararColilla, datosParaIA, TIPOS_CONCEPTO, ES_HORAS, nombreTipo } from '../lib/colilla'
import { ArrowLeft, CircleCheck, FileText, PenLine, Plus, TriangleAlert, X } from 'lucide-react'

// Comparar colilla de pago:
// 1) se lee el PDF en el dispositivo (no se sube ni se guarda),
// 2) el usuario confirma o corrige los conceptos,
// 3) el código compara con la ley y con las marcaciones,
// 4) opcionalmente, con consentimiento, la IA explica los resultados con datos anonimizados.
const DEDUCCIONES = ['salud', 'pension', 'otra_deduccion']
const claveQ = (q) => `${q.ym}|${q.tipo}`
const deClave = (k) => { const [ym, tipo] = k.split('|'); return { ym, tipo } }
const deDdmm = (t) => { const m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : '' }

export default function Colilla() {
  // La comparación siempre es contra la ley: de Configuración solo se toman el salario, el auxilio y las horas de los turnos.
  const cfg = useAsync(getNomina, [], 'nomina')
  const valorConfig = (clave, f) => (cfg.data ? vigente(cfg.data.parametros, clave, f || hoyCO()) ?? 0 : 0)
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
  const desfase = cfg.data?.desfase ?? 1
  // Quincena cuyas horas paga esta colilla (según el desfase de la Configuración), salvo que el usuario elija otra.
  const qHoras = qElegida ? deClave(qElegida) : fecha ? quincenaPagada(fecha, desfase) : null
  const opcionesQ = fecha ? [0, 1, 2].map((n) => quincenaPagada(fecha, n)).concat([moverQuincena(quincenaPagada(fecha, 2), -1)]) : []
  const rangoHoras = qHoras ? rangoPeriodo(qHoras.ym, qHoras.tipo) : null
  const salarioMensual = Number(salario) || valorConfig('salario_mensual', fecha)
  const vh = salarioMensual && fecha ? salarioMensual / (jornadaMaxima(fecha) * 5) : 0

  const leerPDF = async (e) => {
    const archivo = e.target.files?.[0]
    e.target.value = ''
    if (!archivo) return
    if (archivo.type !== 'application/pdf') return setError('Por ahora solo se pueden leer colillas en PDF. Para una foto, use "Ingresar a mano".')
    if (archivo.size > 5e6) return setError('El archivo es muy grande (máximo 5 MB).')
    setError(''); setLeyendo(true)
    try {
      const lineas = await extraerTextoPDF(archivo)
      const p = parsearColilla(lineas)
      if (!p.conceptos.length) throw new Error('No se encontraron conceptos en el PDF. Puede ser un PDF escaneado (imagen). Use "Ingresar a mano".')
      const f = p.fecha || hoyCO()
      setFechaTxt(ddmmaaaa(f))
      setQElegida(null)
      const sal = p.conceptos.find((c) => /SALARIO|SUELDO/.test(c.nombre) && c.cantidad)
      // El salario de la colilla manda (es lo que la empresa liquida); si difiere de Configuración, se avisa.
      const mensualColilla = sal ? Math.round(sal.valor * 30 / sal.cantidad) : 0
      const mensual = mensualColilla || valorConfig('salario_mensual', f)
      setSalario(String(mensual || ''))
      const enConfig = valorConfig('salario_mensual', f)
      setAvisoSalario(mensualColilla && enConfig && Math.abs(mensualColilla - enConfig) > 100
        ? `El salario de la colilla (${money(mensualColilla)} al mes) es distinto al de su Configuración (${money(enConfig)}). Se usa el de la colilla; puede cambiarlo abajo.` : '')
      setNeto(p.neto != null ? String(p.neto) : '')
      const v = mensual / (jornadaMaxima(f) * 5)
      setConceptos(p.conceptos.map((c, i) => ({ id: i, nombre: c.nombre, cantidad: c.cantidad ?? '', valor: c.valor, categoria: clasificar(c, v, f) })))
      setPaso('revisar')
    } catch (err) { setError(err.message) }
    setLeyendo(false)
  }

  const aMano = () => {
    setConceptos([
      { id: 1, nombre: 'Salario', cantidad: 15, valor: Math.round(valorConfig('salario_mensual', fecha) / 2), categoria: 'salario' },
      { id: 2, nombre: 'Auxilio de transporte', cantidad: 15, valor: 0, categoria: 'auxilio' },
      { id: 3, nombre: 'Aporte salud', cantidad: '', valor: 0, categoria: 'salud' },
      { id: 4, nombre: 'Aporte pensión', cantidad: '', valor: 0, categoria: 'pension' },
    ])
    setSalario(String(valorConfig('salario_mensual', fecha) || ''))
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
      const r = rangoMarcaciones(rangoHoras)
      const e = estimarQuincena({ ...(cfg.data ?? await getNomina()), marcaciones: await getMarcaciones(r.desde, r.hasta) }, claveQuincena(qHoras))
      if (e.turnos.length) horasApp = horasParaColilla(e)
    } catch { /* sin marcaciones: se compara solo contra la ley */ }
    setCmp(compararColilla({
      conceptos: conceptos.map((c) => ({ ...c, cantidad: c.cantidad === '' ? null : Number(c.cantidad), valor: Number(c.valor) || 0 })),
      salarioMensual, jornadaSemanal: jornadaMaxima(fecha), fecha, neto: neto === '' ? null : Number(neto), horasApp,
      auxilioActivo: valorConfig('transporte_quincena', fecha) > 0,
    }))
    setInfoQ({ fecha, q: qHoras, rango: rangoHoras })
    setPaso('resultado')
    window.scrollTo(0, 0)
  }

  return (
    <div className="pagina jornada colilla">
      <div className="titulo-fila">
        <h2>Comparar colilla de pago</h2>
        <Link className="btn-sec" to="/jornada"><ArrowLeft size={18} aria-hidden="true" /> Jornada</Link>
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
            <span className="zona-icono"><FileText size={34} aria-hidden="true" /></span>
            <b>{leyendo ? 'Leyendo colilla…' : 'Seleccionar PDF'}</b>
            <small className="tenue">Colilla o desprendible de nómina (máx. 5 MB)</small>
          </label>
          <button className="btn-sec" onClick={aMano}><PenLine size={18} aria-hidden="true" /> Ingresar a mano</button>
          <small className="tenue">¿Tiene una foto? Por ahora ingrese los valores a mano. La comparación usa su salario y las reglas vigentes en Colombia.</small>
        </section>
      )}

      {paso === 'revisar' && (
        <>
          <section className="tarjeta">
            <h3>1. Revise los datos leídos</h3>
            <p className="tenue">Corrija cualquier valor o el tipo de concepto si no coincide con su colilla.</p>
            <div className="grid-config">
              <label>Fecha de la nómina<input inputMode="numeric" placeholder="dd/mm/aaaa" value={fechaTxt} maxLength={10} onChange={(e) => {
                const d = e.target.value.replace(/\D/g, '').slice(0, 8)
                setFechaTxt(d.length > 4 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}` : d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d)
              }} /></label>
              <label>Horas que paga esta colilla
                <select value={qHoras ? claveQ(qHoras) : ''} onChange={(e) => setQElegida(e.target.value)} disabled={!fecha}>
                  {opcionesQ.map((q) => { const r = rangoPeriodo(q.ym, q.tipo); return <option key={claveQ(q)} value={claveQ(q)}>{cap(nombreQuincena(q))} ({ddmmaaaa(r.desde).slice(0, 5)} al {ddmmaaaa(r.hasta).slice(0, 5)})</option> })}
                </select>
              </label>
              <label>Salario mensual<InputMonto className="input-monto" value={salario} onChange={(e) => setSalario(e.target.value)} /></label>
              <label>Neto pagado (según colilla)<InputMonto className="input-monto" value={neto} onChange={(e) => setNeto(e.target.value)} /></label>
            </div>
            {qHoras && <p className="aviso-suave">La colilla del <b>{fechaLarga(fecha)}</b> paga las horas extra y recargos de la <b>{nombreQuincena(qHoras)}</b> ({fechaLarga(rangoHoras.desde)} al {fechaLarga(rangoHoras.hasta)}). Con esas marcaciones se comparan las horas.</p>}
            {avisoSalario && <p className="aviso">{avisoSalario}</p>}
            {vh > 0 && <small className="tenue">Valor hora ordinaria: {money(Math.round(vh))} (salario ÷ {jornadaMaxima(fecha) * 5} h).</small>}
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
                  <button type="button" className="btn-icono" onClick={() => quitar(c.id)} aria-label="Quitar concepto"><X size={16} aria-hidden="true" /></button>
                </li>
              ))}
            </ul>
            <button className="btn-sec" onClick={agregar}><Plus size={18} aria-hidden="true" /> Agregar concepto</button>
          </section>
          {error && <p className="error">{error}</p>}
          <div className="fila-fin">
            <button className="btn-sec" onClick={() => { setPaso('subir'); setConceptos([]) }}>Cancelar</button>
            <button className="btn" onClick={comparar}>Comparar con la ley</button>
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
      const [{ data }, tono] = await Promise.all([supabase.auth.getSession(), getTonoIA()])
      const r = await fetch('/api/asesor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ modo: 'colilla', datos, tono }),
      })
      const j = await r.json().catch(() => ({ error: `Error ${r.status}` }))
      if (!r.ok) throw new Error(j.error)
      setRespuesta(j)
    } catch (e) { setError(e.message) }
    setEstado('')
  }

  const ESTADOS = { ok: ['✓', 'Cuadra'], menos: ['▼', 'Pagado de menos'], mas: ['▲', 'Pagado de más'], info: ['i', 'Informativo'] }
  const devengados = cmp.filas.filter((f) => !DEDUCCIONES.includes(f.categoria))
  const deducciones = cmp.filas.filter((f) => DEDUCCIONES.includes(f.categoria))
  const cuenta = (e) => cmp.filas.filter((f) => f.estado === e).length
  const netoCuadra = cmp.neto != null && Math.abs(cmp.neto - cmp.netoCalc) <= 2
  const maxHoras = Math.max(1, ...(cmp.horas || []).flatMap((h) => [h.colilla, h.app]))
  const conAlerta = cmp.resumen.pagadoDeMenos > 0
  const alertasHoras = alertas.filter((h) => h.concepto.startsWith('Horas')).length
  const Fila = ({ f }) => {
    const [ic, txt] = ESTADOS[f.estado] || ESTADOS.info
    return (
      <li className={'comp2 ' + f.estado}>
        <div className="comp2-info">
          <b className="comp2-nombre">{f.nombre}</b>
          <div className="comp2-meta">
            <span className="chip">{nombreTipo(f.categoria)}</span>
            {f.cantidad != null && <span>{f.cantidad} {ES_HORAS(f.categoria) || f.categoria === 'otro' ? 'h' : 'días'}</span>}
            {f.pctPagado != null && <span className={'pct' + (f.pctLegal != null && f.pctPagado < f.pctLegal ? ' bajo' : '')}>{f.pctPagado} %{f.pctLegal != null ? ` · ley ${f.pctLegal} %` : ''}</span>}
          </div>
          {f.nota && <small className="tenue comp-nota">{f.nota}</small>}
        </div>
        <div className="comp2-valores">
          <b>{money(f.valor)}</b>
          {f.esperado != null && <small>Ley {money(f.esperado)}</small>}
          <span className={'estado-pill ' + f.estado}><span aria-hidden="true">{ic}</span> {txt}</span>
        </div>
      </li>
    )
  }

  return (
    <>
      {infoQ && (
        <div className="res-periodo">
          <div><small>Colilla del</small><b>{fechaLarga(infoQ.fecha)}</b></div>
          <span aria-hidden="true">→</span>
          <div><small>Paga horas de la {nombreQuincena(infoQ.q)}</small><b>{fechaLarga(infoQ.rango.desde)} al {fechaLarga(infoQ.rango.hasta)}</b></div>
        </div>
      )}

      <section className={'tarjeta veredicto2 ' + (conAlerta ? 'con-alerta' : 'ok')}>
        <div className="veredicto2-icono" aria-hidden="true">{conAlerta ? <TriangleAlert size={32} className="naranja" /> : <CircleCheck size={32} className="pos" />}</div>
        <div className="veredicto2-texto">
          <span className="tenue">{conAlerta ? 'Posible pago de menos' : 'Resultado'}</span>
          <b>{conAlerta ? money(cmp.resumen.pagadoDeMenos) : 'Los conceptos cuadran con la ley'}</b>
          <small>{conAlerta ? `En los conceptos pagados${alertasHoras ? `. Además, ${alertasHoras} ${alertasHoras === 1 ? 'tipo de hora no coincide' : 'tipos de hora no coinciden'} con sus marcaciones (por confirmar)` : ''}.` : alertasHoras ? `Pero ${alertasHoras} ${alertasHoras === 1 ? 'tipo de hora no coincide' : 'tipos de hora no coinciden'} con sus marcaciones (por confirmar).` : cmp.hallazgos.length ? 'Hay observaciones informativas abajo.' : 'No se encontraron diferencias.'}</small>
        </div>
        <div className="veredicto2-conteo">
          <span className="estado-pill ok">✓ {cuenta('ok')}</span>
          {cuenta('menos') > 0 && <span className="estado-pill menos">▼ {cuenta('menos')}</span>}
          {cuenta('mas') > 0 && <span className="estado-pill mas">▲ {cuenta('mas')}</span>}
        </div>
      </section>

      <div className="res-totales">
        <div className="tarjeta"><small className="tenue">Devengado</small><b>{money(cmp.totalDev)}</b></div>
        <div className="tarjeta"><small className="tenue">Deducciones</small><b className="neg">−{money(cmp.totalDed)}</b></div>
        <div className={'tarjeta' + (cmp.neto != null ? (netoCuadra ? ' borde-ok' : ' borde-alerta') : '')}>
          <small className="tenue">Neto {cmp.neto != null ? 'en la colilla' : 'calculado'}</small>
          <b>{money(cmp.neto ?? cmp.netoCalc)}</b>
          {cmp.neto != null && <small className={netoCuadra ? 'txt-ok' : 'txt-alerta'}>{netoCuadra ? '✓ Coincide con la suma' : `Suma: ${money(cmp.netoCalc)}`}</small>}
        </div>
      </div>

      {cmp.hallazgos.length > 0 && (
        <section className="tarjeta clara">
          <h3>Qué revisar</h3>
          <ul className="hallazgos2">
            {cmp.hallazgos.map((h, i) => (
              <li key={i} className={h.tipo}>
                <span className="hallazgo2-icono" aria-hidden="true">{h.tipo === 'alerta' ? '!' : 'i'}</span>
                <div>
                  <div className="hallazgo-cabeza"><b>{h.concepto}</b>{h.diferencia !== 0 && <span className={'monto-pill ' + (h.diferencia < 0 ? 'neg' : 'pos')}>{h.diferencia < 0 ? '−' : '+'}{money(Math.abs(h.diferencia))}</span>}</div>
                  <p>{h.detalle}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="tarjeta clara">
        <h3>Concepto por concepto</h3>
        <div className="leyenda">{Object.entries(ESTADOS).map(([k, [ic, t]]) => <span key={k} className={'estado-pill ' + k}>{ic} {t}</span>)}</div>
        {devengados.length > 0 && <><h4 className="grupo-titulo">Devengados <span>{money(cmp.totalDev)}</span></h4><ul className="lista-comp2">{devengados.map((f, i) => <Fila key={i} f={f} />)}</ul></>}
        {deducciones.length > 0 && <><h4 className="grupo-titulo">Deducciones <span className="neg">−{money(cmp.totalDed)}</span></h4><ul className="lista-comp2">{deducciones.map((f, i) => <Fila key={i} f={f} />)}</ul></>}
      </section>

      {cmp.horas?.length > 0 && (
        <section className="tarjeta clara">
          <h3>Horas pagadas vs. marcaciones</h3>
          <p className="tenue">Horas que paga la colilla frente a las de sus marcaciones de {infoQ ? `la ${nombreQuincena(infoQ.q)}` : 'ese periodo'}. Si marcó más, puede faltar pago o la empresa puede usar otras fechas de corte.</p>
          <div className="leyenda"><span className="barra-ley b-colilla" /> Colilla <span className="barra-ley b-marc" /> Sus marcaciones</div>
          <ul className="horas-barras">
            {cmp.horas.map((h) => {
              const dif = Math.round((h.app - h.colilla) * 100) / 100
              return (
                <li key={h.categoria}>
                  <div className="horas-cabeza"><span>{h.nombre}</span>{Math.abs(dif) >= 1 && <span className={'monto-pill ' + (dif > 0 ? 'neg' : 'pos')}>{dif > 0 ? `Faltan ${dif} h` : `${-dif} h de más`}</span>}</div>
                  <div className="barra"><i className="b-colilla" style={{ width: `${(h.colilla / maxHoras) * 100}%` }} /><em>{h.colilla} h</em></div>
                  <div className="barra"><i className="b-marc" style={{ width: `${(h.app / maxHoras) * 100}%` }} /><em>{h.app} h</em></div>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <section className="tarjeta tarjeta-ia">
        <h3>Explicación con IA</h3>
        <p className="tenue">La IA explica los hallazgos, cita la norma y sugiere preguntas para nómina. Solo se envían los conceptos y las cifras: nunca su nombre, cédula, empresa, NIT ni cargo.</p>
        <label>Pregunta adicional (opcional)<input value={pregunta} maxLength={500} onChange={(e) => setPregunta(e.target.value)} placeholder="Ej. ¿Me deben pagar la hora de almuerzo?" /></label>
        <button type="button" className="enlace" onClick={() => setVerDatos(!verDatos)}>{verDatos ? 'Ocultar' : 'Ver'} los datos que se enviarán</button>
        {verDatos && <pre className="json">{JSON.stringify(datos, null, 2)}</pre>}
        <label className="check"><input type="checkbox" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} /> Autorizo el envío de estos datos a DeepSeek para este análisis.</label>
        <button className="btn" disabled={!acepto || estado === 'enviando'} onClick={pedirIA}>{estado === 'enviando' ? 'Analizando… (puede tardar unos 30 segundos)' : 'Pedir explicación'}</button>
        {error && <p className="error">{error}</p>}
        {respuesta && <div className="respuesta-ia"><Markdown texto={respuesta.texto} />{respuesta.uso && <small className="tenue">Modelo {respuesta.modelo} · {respuesta.uso.total_tokens} tokens</small>}</div>}
      </section>

      <small className="tenue">Cálculo informativo según la ley colombiana vigente en la fecha de la nómina. No reemplaza la asesoría de un abogado laboral ni del Ministerio del Trabajo.</small>
      <div className="fila-fin"><button className="btn-sec" onClick={onVolver}><ArrowLeft size={18} aria-hidden="true" /> Corregir datos</button></div>
    </>
  )
}
