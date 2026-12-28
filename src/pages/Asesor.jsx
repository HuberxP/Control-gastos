import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { getHistorialMensual, getCatalogos, getResumen, getDeudas, getMetas, getTonoIA, getUltimoAnalisis, guardarAnalisis } from '../lib/data'
import { useAsync } from '../lib/useAsync'
import { BotonGuardar } from '../lib/guardar'
import { leerPerfil } from '../lib/perfil'
import Markdown from '../lib/Markdown'

// Asesor IA con consentimiento explícito:
// 1) armamos un resumen AGREGADO y ANONIMIZADO (sin descripciones, sin nombres de personas),
// 2) te lo mostramos tal cual,
// 3) solo si aceptas, se envía a DeepSeek a través de nuestra función de Netlify.
async function armarDatos(meses) {
  const [movs, cat, res, deudas, metas] = await Promise.all([getHistorialMensual(meses), getCatalogos(), getResumen(), getDeudas(), getMetas()])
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
    metas_ahorro: metas.filter((m) => m.activa).map((m) => ({ meta: m.nombre, objetivo: m.objetivo, ahorrado: m.ahorrado, fecha_limite: m.fecha_limite })),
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
  const [avisoGuardado, setAvisoGuardado] = useState('')
  const ultimo = useAsync(getUltimoAnalisis, [], 'ultimo-analisis')

  const preparar = async () => {
    setError(''); setAvisoGuardado(''); setRespuesta(null); setAcepto(false); setEstado('preparando')
    try { setDatos(await armarDatos(meses)) } catch (e) { setError(e.message) }
    setEstado('')
  }

  const enviar = async () => {
    setEstado('enviando'); setError(''); setAvisoGuardado('')
    try {
      const [{ data }, tono] = await Promise.all([supabase.auth.getSession(), getTonoIA()])
      const r = await fetch('/api/asesor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ datos, pregunta, tono }),
      })
      const j = await r.json().catch(() => ({ error: `Error ${r.status}` }))
      if (!r.ok) throw new Error(j.error)
      setRespuesta(j)
      // El análisis ya se pagó y se ve en pantalla: si no se puede guardar, se avisa sin perderlo.
      try {
        await guardarAnalisis({ datos: { ...datos, ...(pregunta && { pregunta }) }, resumen: j.texto, modelo: j.modelo })
        setAvisoGuardado('Guardado como su último análisis. También puede pedírselo a Alexa.')
      } catch (e) { setAvisoGuardado(`No se pudo guardar este análisis: ${e.message}`) }
    } catch (e) { setError(e.message) }
    setEstado('')
  }

  return (
    <div className="stack">
      <h2>Asesor Financiero IA <small className="tenue">DeepSeek</small></h2>
      <section className="tarjeta">
        <p className="tenue">No se envía ninguna información sin su aprobación previa. Solo se comparten totales por mes y categoría, saldos y deudas anonimizadas; nunca descripciones ni nombres de personas.</p>
        <div className="grid-2">
          <label>Periodo
            <select value={meses} onChange={(e) => setMeses(Number(e.target.value))}><option value={1}>Mes Actual</option><option value={3}>Últimos 3 Meses</option><option value={6}>Últimos 6 Meses</option></select>
          </label>
          <label>Consulta Específica (Opcional)<input value={pregunta} onChange={(e) => setPregunta(e.target.value)} placeholder="Ej.: ¿Cómo puedo ahorrar $500.000 al mes?" /></label>
        </div>
        <BotonGuardar onClick={preparar} ocupado={estado === 'preparando'}>{estado === 'preparando' ? 'Preparando…' : '1. Preparar Datos'}</BotonGuardar>
      </section>

      {datos && (
        <section className="tarjeta">
          <h3>Vista Previa de los Datos a Enviar</h3>
          <pre className="json">{JSON.stringify(datos, null, 2)}</pre>
          <label className="check"><input type="checkbox" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} /> Autorizo el envío de estos datos a DeepSeek para este análisis.</label>
          <BotonGuardar disabled={!acepto} ocupado={estado === 'enviando'} onClick={enviar}>{estado === 'enviando' ? 'Analizando… (puede tardar unos 30 segundos)' : '2. Solicitar Análisis'}</BotonGuardar>
        </section>
      )}

      {error && <p className="error">{error}</p>}
      {respuesta && (
        <section className="tarjeta">
          <h3>Resultado del Análisis</h3>
          <Markdown texto={respuesta.texto} />
          {avisoGuardado && <p className="tenue">{avisoGuardado}</p>}
          {respuesta.uso && <small className="tenue">Modelo {respuesta.modelo} · {respuesta.uso.total_tokens} tokens</small>}
        </section>
      )}

      {!respuesta && ultimo.data && (
        <section className="tarjeta">
          <h3>Último Análisis Guardado</h3>
          <p className="tenue">{new Date(ultimo.data.creado).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'long', timeStyle: 'short' })} · {ultimo.data.origen === 'alexa' ? 'Pedido por Alexa' : 'Pedido en la Aplicación'}</p>
          <Markdown texto={ultimo.data.resumen} />
        </section>
      )}
      {ultimo.error && <p className="error">No se pudo cargar el último análisis: {ultimo.error}</p>}
    </div>
  )
}
