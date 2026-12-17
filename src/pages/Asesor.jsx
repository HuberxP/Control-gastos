import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { getHistorialMensual, getCatalogos, getResumen, getDeudas } from '../lib/data'
import { leerPerfil } from '../lib/perfil'

// Asesor IA con consentimiento explícito:
// 1) armamos un resumen AGREGADO y ANONIMIZADO (sin descripciones, sin nombres de personas),
// 2) te lo mostramos tal cual,
// 3) solo si aceptas, se envía a DeepSeek a través de nuestra función de Netlify.
async function armarDatos(meses) {
  const [movs, cat, res, deudas] = await Promise.all([getHistorialMensual(meses), getCatalogos(), getResumen(), getDeudas()])
  const nombres = Object.fromEntries(cat.categorias.map((c) => [c.id, c.nombre]))
  const porMes = {}
  for (const m of movs) {
    const ym = m.fecha.slice(0, 7)
    porMes[ym] ??= { ingresos: 0, egresos: 0, por_categoria: {} }
    if (m.tipo === 'ingreso') porMes[ym].ingresos += Number(m.monto)
    if (m.tipo === 'egreso') {
      porMes[ym].egresos += Number(m.monto)
      const n = nombres[m.categoria_id] || 'Sin categoría'
      porMes[ym].por_categoria[n] = (porMes[ym].por_categoria[n] || 0) + Number(m.monto)
    }
  }
  const activas = deudas.filter((d) => d.estado !== 'saldada' && d.pendiente > 0)
  return {
    moneda: 'COP',
    fecha_hoy: res.hoy,
    meses: porMes,
    saldo_total: res.saldo_total,
    gasto_diario_promedio_30d: res.gasto_diario,
    gastos_fijos_pendientes: res.fijos_pendientes,
    topes_mensuales: res.topes.map((t) => ({ categoria: t.categoria, tope: t.tope, gastado_este_mes: t.gastado })),
    deudas: activas.map((d, i) => ({ quien: `Persona ${i + 1}`, direccion: d.direccion, pendiente: d.pendiente, estado: d.estado, fecha_limite: d.fecha_limite })),
    perfil: leerPerfil(),
  }
}

export default function Asesor() {
  const [meses, setMeses] = useState(3)
  const [pregunta, setPregunta] = useState('')
  const [datos, setDatos] = useState(null)
  const [acepto, setAcepto] = useState(false)
  const [estado, setEstado] = useState('')
  const [respuesta, setRespuesta] = useState(null)
  const [error, setError] = useState('')

  const preparar = async () => {
    setError(''); setRespuesta(null); setAcepto(false); setEstado('preparando')
    try { setDatos(await armarDatos(meses)) } catch (e) { setError(e.message) }
    setEstado('')
  }

  const enviar = async () => {
    setEstado('enviando'); setError('')
    try {
      const { data } = await supabase.auth.getSession()
      const r = await fetch('/api/asesor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ datos, pregunta }),
      })
      const j = await r.json().catch(() => ({ error: `Error ${r.status}` }))
      if (!r.ok) throw new Error(j.error)
      setRespuesta(j)
    } catch (e) { setError(e.message) }
    setEstado('')
  }

  return (
    <div className="stack">
      <h2>Asesor IA ✨ <small className="tenue">DeepSeek</small></h2>
      <section className="tarjeta">
        <p className="tenue">Nada se envía hasta que veas exactamente qué datos salen y lo apruebes. Van totales por mes y categoría, saldos y deudas sin nombres; nunca descripciones ni personas.</p>
        <div className="grid-2">
          <label>Periodo
            <select value={meses} onChange={(e) => setMeses(Number(e.target.value))}><option value={1}>Este mes</option><option value={3}>Últimos 3 meses</option><option value={6}>Últimos 6 meses</option></select>
          </label>
          <label>Pregunta (opcional)<input value={pregunta} onChange={(e) => setPregunta(e.target.value)} placeholder="¿Cómo puedo ahorrar 500 mil al mes?" /></label>
        </div>
        <button className="btn" onClick={preparar} disabled={estado === 'preparando'}>{estado === 'preparando' ? 'Preparando…' : '1. Preparar datos'}</button>
      </section>

      {datos && (
        <section className="tarjeta">
          <h3>Esto es lo que se enviaría</h3>
          <pre className="json">{JSON.stringify(datos, null, 2)}</pre>
          <label className="check"><input type="checkbox" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} /> Acepto enviar estos datos a DeepSeek para este análisis.</label>
          <button className="btn" disabled={!acepto || estado === 'enviando'} onClick={enviar}>{estado === 'enviando' ? 'Analizando… (puede tardar ~30 s)' : '2. Pedir análisis'}</button>
        </section>
      )}

      {error && <p className="error">{error}</p>}
      {respuesta && (
        <section className="tarjeta">
          <h3>Análisis</h3>
          <Markdown texto={respuesta.texto} />
          {respuesta.uso && <small className="tenue">Modelo {respuesta.modelo} · {respuesta.uso.total_tokens} tokens</small>}
        </section>
      )}
    </div>
  )
}

// Markdown muy básico (títulos, viñetas, negritas) sin dependencias extra y sin HTML crudo.
function Markdown({ texto }) {
  const inline = (s) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p))
  return (
    <div className="md">
      {texto.split('\n').map((l, i) => {
        if (/^#{1,6}\s/.test(l)) return <h4 key={i}>{inline(l.replace(/^#+\s/, ''))}</h4>
        if (/^\s*([-*]|\d+\.)\s/.test(l)) return <li key={i}>{inline(l.replace(/^\s*([-*]|\d+\.)\s/, ''))}</li>
        if (!l.trim()) return <br key={i} />
        return <p key={i}>{inline(l)}</p>
      })}
    </div>
  )
}
