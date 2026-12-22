// Lógica del Asesor IA, común a cualquier hosting (Netlify o Cloudflare Pages).
// ¿Por qué en el servidor y no en el navegador? Porque la API key de DeepSeek es secreta:
// vive en las variables de entorno del hosting y nunca llega al cliente.
//
// Flujo:
// 1. El navegador manda el token de sesión de Supabase + el resumen ya anonimizado
//    que el usuario vio y aprobó.
// 2. Verificamos con Supabase que ese token es del propietario (RPC es_propietario).
// 3. Reenviamos a DeepSeek y devolvemos el texto.
//
// `env(nombre)` es una función que lee una variable de entorno del hosting.

async function esPropietario(token, env) {
  const url = env('SUPABASE_URL') || env('VITE_SUPABASE_URL')
  const key = env('SUPABASE_PUBLISHABLE_KEY') || env('VITE_SUPABASE_PUBLISHABLE_KEY')
  if (!url || !key) throw new Error('Faltan SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY en las variables del hosting')
  const r = await fetch(`${url}/rest/v1/rpc/es_propietario`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: '{}',
  })
  return r.ok && (await r.json()) === true
}

const SISTEMA = `Eres un asesor de finanzas personales para una persona en Colombia.
Respondes en español, con montos en pesos colombianos (COP).
Analiza los datos agregados que recibes (no inventes cifras que no estén ahí) y entrega:
1. Un diagnóstico breve (3-5 viñetas) de cómo va su dinero.
2. Patrones o alertas: categorías que crecen, topes superados, gasto hormiga, deudas.
3. De 3 a 5 consejos concretos y accionables, con montos estimados cuando sea posible.
4. Si hay metas en el perfil, di si va en camino y qué ajustar.
Usa formato Markdown con títulos cortos. Sé honesto y concreto; nada de relleno.`

export async function manejarAsesor(req, env) {
  if (req.method !== 'POST') return new Response('Método no permitido', { status: 405 })

  const token = req.headers.get('authorization')?.replace(/^Bearer /, '')
  if (!token) return Response.json({ error: 'Falta la sesión' }, { status: 401 })

  try {
    if (!(await esPropietario(token, env))) return Response.json({ error: 'No autorizado' }, { status: 403 })
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 })
  }

  const apiKey = env('DEEPSEEK_API_KEY')
  if (!apiKey) return Response.json({ error: 'Falta configurar DEEPSEEK_API_KEY en las variables de entorno del hosting.' }, { status: 500 })

  const { datos, pregunta } = await req.json()
  if (!datos || JSON.stringify(datos).length > 30000) return Response.json({ error: 'Datos vacíos o demasiado grandes' }, { status: 400 })

  const r = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: env('DEEPSEEK_MODEL') || 'deepseek-chat',
      temperature: 0.4,
      max_tokens: 1800,
      messages: [
        { role: 'system', content: SISTEMA },
        { role: 'user', content: `Datos (JSON):\n${JSON.stringify(datos)}\n\n${pregunta ? `Pregunta específica: ${String(pregunta).slice(0, 1000)}` : 'Haz el análisis general.'}` },
      ],
    }),
  })

  if (!r.ok) {
    const detalle = await r.text()
    return Response.json({ error: `DeepSeek respondió ${r.status}: ${detalle.slice(0, 300)}` }, { status: 502 })
  }
  const j = await r.json()
  return Response.json({ texto: j.choices?.[0]?.message?.content ?? '', modelo: j.model, uso: j.usage })
}
