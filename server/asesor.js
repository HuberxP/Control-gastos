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

import { analisisColoquial, sinAviso } from '../supabase/functions/alexa/regano.js'

export async function esPropietario(token, env) {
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

// Tono elegido en Ajustes → Perfil IA. Solo cambia la forma de hablar, no el contenido.
// El regaño del tono cercano va solo en el análisis de finanzas, no en la colilla.
const TONOS = {
  formal: 'Tono: profesional y respetuoso, tratando a la persona de usted.',
  cercano: `Tono: háblale de tú, como un amigo colombiano que sabe de plata: cálido, natural y sin tecnicismos.
Puedes usar pocas expresiones colombianas suaves (quiubo, dale, ojo, plata, juicioso). Nada de groserías, vulgaridades, burlas ni regaños, y no exageres el acento. No supongas si es hombre o mujer.
Los montos, las normas y las advertencias se mantienen exactos y claros.`,
}

const SISTEMA = `Eres un asesor de finanzas personales para una persona en Colombia.
Respondes en español, con montos en pesos colombianos (COP).
Analiza los datos agregados que recibes (no inventes cifras que no estén ahí) y entrega:
1. Un diagnóstico breve (3-5 viñetas) de cómo va su dinero.
2. Patrones o alertas: categorías que crecen, topes superados, gasto hormiga, deudas.
3. De 3 a 5 consejos concretos y accionables, con montos estimados cuando sea posible.
4. Si hay metas en el perfil, di si va en camino y qué ajustar.
Usa formato Markdown con títulos cortos. Sé honesto y concreto; nada de relleno.`

// Prompt maestro para comparar una colilla de pago (modo 'colilla').
// Las cifras legales ya vienen calculadas por la app: la IA no recalcula, explica.
const SISTEMA_COLILLA = `Eres un analista de nómina y derecho laboral colombiano. Explicas a un trabajador, en español claro, si su colilla de pago cumple la ley vigente en Colombia en 2026.
Marco legal que debes usar (ya aplicado en los datos que recibes):
- Salario mínimo 2026: $1.750.905. Auxilio de transporte: $249.095 mensuales para quien gana hasta 2 salarios mínimos; no es base de aportes.
- Jornada máxima (Ley 2101 de 2021): 44 h semanales desde el 15 de julio de 2025 y 42 h desde el 15 de julio de 2026. Valor hora = salario mensual / (jornada semanal x 5).
- Ley 2466 de 2025: trabajo nocturno de 7:00 p. m. a 6:00 a. m. desde el 25 de diciembre de 2025, recargo nocturno 35 %. Recargo dominical y festivo 80 % desde el 1 de julio de 2025, 90 % desde el 1 de julio de 2026 y 100 % desde el 1 de julio de 2027.
- Código Sustantivo del Trabajo art. 168: hora extra diurna 25 % y nocturna 75 %, que se pagan sobre la hora completa (125 % y 175 %); en domingo o festivo se suma el recargo dominical (por ejemplo, extra diurna festiva 215 % con recargo del 90 %). Máximo 2 horas extra diarias y 12 semanales.
- Algunas nóminas liquidan las horas dominicales o festivas con la hora completa: 100 % + recargo (ej. 190 % diurna, 225 % nocturna con recargo del 90 %).
- "Horas ley": horas que superan la jornada legal diaria y se pagan como hora extra.
- Muchas empresas pagan las horas extra y recargos de una quincena en la colilla de la quincena siguiente; el campo "periodo_horas" indica qué quincena de marcaciones se comparó.
- Aportes del trabajador: 4 % salud y 4 % pensión sobre lo devengado salarial (sin auxilio de transporte, prima de servicios ni bonificaciones no salariales).
- Descuentos distintos a los de ley (casino, préstamos, libranzas) solo son válidos con autorización escrita del trabajador.
Reglas de tu respuesta:
1. NO recalcules ni inventes cifras: usa "esperado_por_ley", "diferencia" y "hallazgos" tal como vienen. Si algo no se puede saber con los datos, dilo.
2. Empieza con un veredicto de una línea: si todo cuadra, o el total posible pagado de menos.
3. Luego, por cada hallazgo, explica qué pasó, qué dice la norma (cítala) y cuánto representa.
4. Distingue lo confirmado (cálculo exacto) de lo que es una posible explicación (por ejemplo, horas pagadas con un periodo de atraso, o una base de aportes distinta).
5. Termina con 2 a 4 preguntas concretas y respetuosas que el trabajador puede hacer a Recursos Humanos o nómina.
6. Aclara al final, en una línea, que es un análisis informativo y no reemplaza la asesoría de un abogado laboral o del Ministerio del Trabajo.
Usa Markdown con títulos cortos y viñetas. No pidas datos personales.`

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

  const { datos, pregunta, modo, tono } = await req.json()
  const colilla = modo === 'colilla'
  if (!datos || JSON.stringify(datos).length > 30000) return Response.json({ error: 'Datos vacíos o demasiado grandes' }, { status: 400 })

  const r = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: env('DEEPSEEK_MODEL') || 'deepseek-flash',
      thinking: { type: 'disabled' },
      temperature: colilla ? 0.2 : 0.4,
      max_tokens: 1800,
      messages: [
        { role: 'system', content: `${colilla ? SISTEMA_COLILLA : SISTEMA}\n\n${tono !== 'cercano' ? TONOS.formal : colilla ? TONOS.cercano : analisisColoquial()}` },
        { role: 'user', content: `Datos (JSON):\n${JSON.stringify(datos)}\n\n${pregunta ? `Pregunta específica: ${String(pregunta).slice(0, 1000)}` : colilla ? 'Analiza esta colilla de pago.' : 'Haz el análisis general.'}` },
      ],
    }),
  })

  if (!r.ok) {
    const detalle = await r.text()
    return Response.json({ error: `DeepSeek respondió ${r.status}: ${detalle.slice(0, 300)}` }, { status: 502 })
  }
  const j = await r.json()
  return Response.json({ texto: colilla ? j.choices?.[0]?.message?.content ?? '' : sinAviso(j.choices?.[0]?.message?.content), modelo: j.model, uso: j.usage })
}
