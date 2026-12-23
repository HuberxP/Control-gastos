// Skill privada de Alexa para ESX (Supabase Edge Function).
// Desplegar con verify_jwt = false: Alexa no envía un token de Supabase. En su lugar se exige
// la firma de Amazon, la hora, el Skill ID y el usuario de Amazon del propietario.
//
// Secretos (Supabase → Edge Functions → Secrets):
//   ALEXA_SKILL_ID    → amzn1.ask.skill.…
//   ALEXA_USER_ID     → amzn1.ask.account.… (cambia si se desactiva y reactiva la skill)
//   DEEPSEEK_API_KEY  → clave de DeepSeek (también acepta DEEPSEEK_KEY, la del bot)
//   DEEPSEEK_MODEL    → opcional
import { createClient } from 'npm:@supabase/supabase-js@2'
import { SkillRequestSignatureVerifier } from 'npm:ask-sdk-express-adapter@2.14.0'
import { anonimizar, atender, autorizada, decir, MESES } from './logica.js'

const env = (k: string) => Deno.env.get(k) ?? ''
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
const firma = new SkillRequestSignatureVerifier()

// Una fila que sigue pendiente después de este tiempo se considera perdida.
const VIGENCIA_MS = 3 * 60_000

const SISTEMA = `Eres un asesor de finanzas personales para una persona en Colombia.
Tu respuesta se leerá en voz alta por un altavoz. Responde en español, tratando de usted, en máximo 130 palabras.
Usa frases cortas en texto corrido: sin Markdown, listas, títulos, emojis ni símbolos.
Escribe los montos como números enteros sin puntos ni comas, seguidos de la palabra pesos.
Di primero cómo va su dinero, luego la alerta más importante y termina con dos consejos concretos.
Usa solo las cifras de los datos; no inventes ni recalcules.`

// deno-lint-ignore no-explicit-any
const ok = ({ data, error }: any) => {
  if (error) throw new Error(error.message)
  return data
}

async function datosIA() {
  const resumen = ok(await db.rpc('resumen'))
  const [anio, mes] = resumen.hoy.split('-').map(Number)
  const desde = new Date(Date.UTC(anio, mes - MESES, 1)).toISOString().slice(0, 10)
  const [movimientos, categorias, deudas, metas] = await Promise.all([
    db.from('movimientos').select('fecha,tipo,monto,categoria_id,deuda_id').gte('fecha', desde).lte('fecha', resumen.hoy).is('deuda_id', null),
    db.from('categorias').select('id,nombre'),
    db.from('v_deudas').select('direccion,pendiente,estado,fecha_limite'),
    db.from('metas').select('objetivo,ahorrado,fecha_limite,activa'),
  ])
  return anonimizar({ resumen, movimientos: ok(movimientos), categorias: ok(categorias), deudas: ok(deudas), metas: ok(metas) })
}

async function consultarDeepSeek(id: number, datos: unknown) {
  try {
    const r = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('DEEPSEEK_API_KEY') || env('DEEPSEEK_KEY')}` },
      body: JSON.stringify({
        model: env('DEEPSEEK_MODEL') || 'deepseek-flash',
        thinking: { type: 'disabled' },
        temperature: 0.3,
        max_tokens: 500,
        messages: [
          { role: 'system', content: SISTEMA },
          { role: 'user', content: `Datos (JSON):\n${JSON.stringify(datos)}\n\nHaga el análisis general.` },
        ],
      }),
      signal: AbortSignal.timeout(90_000),
    })
    const j = await r.json().catch(() => null)
    const texto = j?.choices?.[0]?.message?.content
    if (!r.ok || !texto) throw new Error(`DeepSeek respondió ${r.status}: ${JSON.stringify(j?.error ?? null).slice(0, 200)}`)
    ok(await db.from('analisis_ia').update({ estado: 'listo', resumen: texto, modelo: j.model }).eq('id', id))
  } catch (e) {
    console.error('alexa/deepseek', e)
    const { error } = await db.from('analisis_ia').update({ estado: 'error', error: String((e as Error).message).slice(0, 300) }).eq('id', id)
    if (error) console.error('alexa/analisis_ia', error.message)
  }
}

const deps = {
  ahora: () => Date.now(),
  esperar: (ms: number) => new Promise((r) => setTimeout(r, ms)),
  resumen: async () => ok(await db.rpc('resumen')),
  datosIA,
  leer: async (id: number) => ok(await db.from('analisis_ia').select('id,creado,estado,resumen').eq('id', id).maybeSingle()),
  ultimo: async () =>
    ok(await db.from('analisis_ia').select('id,creado,resumen').eq('estado', 'listo').order('creado', { ascending: false }).limit(1).maybeSingle()),
  pendiente: async () =>
    ok(await db.from('analisis_ia').select('id').eq('estado', 'pendiente')
      .gte('creado', new Date(Date.now() - VIGENCIA_MS).toISOString()).order('creado', { ascending: false }).limit(1).maybeSingle()),
  enviadosHoy: async () => {
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
    const { count, error } = await db.from('analisis_ia').select('id', { count: 'exact', head: true }).gte('creado', `${hoy}T00:00:00-05:00`)
    if (error) throw new Error(error.message)
    return count ?? 0
  },
  iniciar: async (datos: unknown) => {
    const fila = ok(await db.from('analisis_ia').insert({ origen: 'alexa', datos_enviados: datos }).select('id').single())
    // Sigue corriendo aunque ya le hayamos respondido a Alexa.
    // @ts-ignore EdgeRuntime solo existe en Supabase
    EdgeRuntime.waitUntil(consultarDeepSeek(fila.id, datos))
    return fila
  },
}

Deno.serve(async (req) => {
  const inicio = Date.now()
  if (req.method !== 'POST') return new Response('Método no permitido', { status: 405 })
  const texto = await req.text()

  let cuerpo
  try {
    await firma.verify(texto, Object.fromEntries(req.headers))
    cuerpo = JSON.parse(texto)
  } catch (e) {
    console.warn('alexa: firma rechazada', (e as Error).message)
    return new Response('Solicitud no válida', { status: 400 })
  }

  const permiso = autorizada(cuerpo, { skillId: env('ALEXA_SKILL_ID'), userId: env('ALEXA_USER_ID') })
  if (!permiso.ok) {
    if (permiso.motivo !== 'usuario') return new Response('Solicitud no válida', { status: 400 })
    // La firma y la skill ya son válidas: se registra el identificador para poder autorizarlo a mano.
    console.warn('alexa: usuario sin autorizar', cuerpo.context?.System?.user?.userId)
    return Response.json(decir('Esta cuenta de Amazon no está autorizada para consultar ESX.'))
  }

  try {
    return Response.json(await atender(cuerpo, deps, inicio))
  } catch (e) {
    console.error('alexa', e)
    return Response.json(decir('No pude consultar sus finanzas en este momento. Inténtelo de nuevo más tarde.'))
  }
})
