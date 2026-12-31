// Skill privada de Alexa para ESX (Supabase Edge Function).
// Desplegar con verify_jwt = false: Alexa no envía un token de Supabase. En su lugar se exige
// la firma de Amazon, la hora, el Skill ID y el usuario de Amazon del propietario.
//
// Secretos (Supabase → Edge Functions → Secrets):
//   ALEXA_SKILL_ID    → amzn1.ask.skill.…
//   ALEXA_USER_ID     → amzn1.ask.account.… (cambia si se desactiva y reactiva la skill)
//   DEEPSEEK_API_KEY  → clave de DeepSeek (también acepta DEEPSEEK_KEY, la del bot)
//   DEEPSEEK_MODEL    → opcional
//   ALEXA_IA_PREGUNTAS → opcional; "no" apaga la IA que interpreta preguntas
import { createClient } from 'npm:@supabase/supabase-js@2'
import { crearVerificador } from './firma.ts'
import { anonimizar, atender, autorizada, decir } from './logica.js'
import { SISTEMA } from './ia.js'
import { ajustarReceta, MAX_CHAT, pedirRecetas } from '../../../server/recetas.js'
import { buscarPasajes } from '../../../server/viajes.js'
import { analisisColoquial } from './regano.js'

const env = (k: string) => Deno.env.get(k) ?? ''
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
const firma = crearVerificador()

// Una fila que sigue pendiente después de este tiempo se considera perdida.
const VIGENCIA_MS = 3 * 60_000

// Cómo habla la IA según el tono elegido en la app (Ajustes → Perfil IA).
const FORMAL = 'Trate a la persona de usted, con tono profesional y respetuoso.'

const sistema = (tono: string) => `Eres un asesor de finanzas personales para una persona en Colombia.
Tu respuesta se leerá en voz alta por un altavoz. Responde en español, en máximo ${tono === 'cercano' ? 170 : 130} palabras.
${tono === 'cercano' ? analisisColoquial() : FORMAL}
Usa frases cortas en texto corrido: sin Markdown, listas, títulos, emojis ni símbolos.
Escribe los montos como números enteros sin puntos ni comas, seguidos de la palabra pesos.
Di primero cómo va su dinero, luego la alerta más importante y después dos consejos concretos.
Los totales por mes son del periodo indicado en los datos; menciónalo al empezar.
Usa solo las cifras de los datos; no inventes ni recalcules.`

// deno-lint-ignore no-explicit-any
const ok = ({ data, error }: any) => {
  if (error) throw new Error(error.message)
  return data
}

async function datosIA(meses: number) {
  const resumen = ok(await db.rpc('resumen'))
  const [anio, mes, dia] = resumen.hoy.split('-').map(Number)
  const desde = new Date(meses === 1 ? Date.UTC(anio, mes - 1, dia - 29) : Date.UTC(anio, mes - meses, 1)).toISOString().slice(0, 10)
  const [movimientos, categorias, deudas, metas] = await Promise.all([
    db.from('movimientos').select('fecha,tipo,monto,categoria_id,deuda_id').gte('fecha', desde).lte('fecha', resumen.hoy).is('deuda_id', null),
    db.from('categorias').select('id,nombre'),
    db.from('v_deudas').select('direccion,pendiente,estado,fecha_limite'),
    db.from('metas').select('objetivo,ahorrado,fecha_limite,activa'),
  ])
  return anonimizar({ periodo: meses, resumen, movimientos: ok(movimientos), categorias: ok(categorias), deudas: ok(deudas), metas: ok(metas) })
}

async function consultarDeepSeek(id: number, datos: unknown, tono: string) {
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
          { role: 'system', content: sistema(tono) },
          { role: 'user', content: `Datos (JSON):\n${JSON.stringify(datos)}\n\nHaz el análisis general.` },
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

// Alexa pregunta después si ya llegaron: si DeepSeek falla no aparece ninguna, y a los 60 segundos lo dice.
async function guardarRecetas(pedido: { modo: string } & Record<string, unknown>) {
  const inicio = Date.now()
  try {
    const { recetas, uso } = await pedirRecetas({ apiKey: env('DEEPSEEK_API_KEY') || env('DEEPSEEK_KEY'), modelo: env('DEEPSEEK_MODEL') || undefined, ...pedido })
    ok(await db.from('recetas').insert(recetas.map(({ nombre, ...datos }: { nombre: string }) => ({ modo: pedido.modo, nombre, datos }))))
    console.log('alexa/recetas ms', Date.now() - inicio, 'tokens', uso?.prompt_tokens, uso?.completion_tokens)
  } catch (e) {
    console.error('alexa/recetas', Date.now() - inicio, (e as Error).message)
  }
}

// Lo que se pregunta o se pide cambiar de una receta. Si falla, no se guarda nada y la receta sigue igual.
type Receta = { id: number; nombre: string; datos: unknown; chat?: unknown[] }
async function conversarReceta(receta: Receta, mensaje: string, hay: unknown[], t: number) {
  const inicio = Date.now()
  try {
    const { respuesta, receta: nueva, uso } = await ajustarReceta({ apiKey: env('DEEPSEEK_API_KEY') || env('DEEPSEEK_KEY'), modelo: env('DEEPSEEK_MODEL') || undefined, receta, mensaje, hay, chat: receta.chat })
    const chat = [...(receta.chat ?? []), { de: 'usuario', texto: mensaje }, { de: 'ia', texto: respuesta, t, ...(nueva && { receta: true }) }].slice(-MAX_CHAT)
    const { nombre, ...datos } = nueva ?? {}
    ok(await db.from('recetas').update({ chat, ...(nueva && { nombre, datos, paso: null, hechos: [] }) }).eq('id', receta.id))
    console.log('alexa/ajuste ms', Date.now() - inicio, 'tokens', uso?.prompt_tokens, uso?.completion_tokens, nueva ? 'cambió' : '')
  } catch (e) {
    console.error('alexa/ajuste', Date.now() - inicio, (e as Error).message)
  }
}

// Alexa pregunta después si ya terminó. Si falla, Airi pide el precio en voz alta.
async function guardarPasajes(id: number, viaje: Record<string, unknown>) {
  const inicio = Date.now()
  let cambios: Record<string, unknown> = { estado: 'error' }
  try {
    const { opciones, fuentes, paginas, propuestas } = await buscarPasajes({ apiKey: env('DEEPSEEK_API_KEY') || env('DEEPSEEK_KEY'), viaje })
    cambios = { estado: 'listo', opciones, fuentes }
    console.log('alexa/pasajes ms', Date.now() - inicio, 'paginas', paginas, 'propuestas', propuestas, 'opciones', opciones.length)
  } catch (e) {
    console.error('alexa/pasajes', Date.now() - inicio, (e as Error).message)
  }
  const { error } = await db.from('viajes').update(cambios).eq('id', id)
  if (error) console.error('alexa/viajes', error.message)
}

// Solo se envía el texto de la pregunta. Si DeepSeek tarda o falla, Alexa responde "no le entendí".
async function interpretarIA(texto: string) {
  if (env('ALEXA_IA_PREGUNTAS') === 'no') return null
  try {
    const r = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('DEEPSEEK_API_KEY') || env('DEEPSEEK_KEY')}` },
      body: JSON.stringify({
        model: env('DEEPSEEK_MODEL') || 'deepseek-flash',
        thinking: { type: 'disabled' },
        temperature: 0,
        max_tokens: 80,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: SISTEMA }, { role: 'user', content: texto }],
      }),
      signal: AbortSignal.timeout(3500),
    })
    if (!r.ok) throw new Error(`DeepSeek respondió ${r.status}`)
    const j = await r.json()
    // Solo el consumo: la pregunta no queda en los registros.
    console.log('alexa/interpretar tokens', j.usage?.prompt_tokens, j.usage?.completion_tokens)
    return j.choices?.[0]?.message?.content ?? null
  } catch (e) {
    console.warn('alexa/interpretar', (e as Error).message)
    return null
  }
}

const deps = {
  interpretarIA,
  ahora: () => Date.now(),
  esperar: (ms: number) => new Promise((r) => setTimeout(r, ms)),
  resumen: async () => ok(await db.rpc('resumen')),
  // Si la preferencia no se puede leer, Alexa sigue funcionando en tono formal.
  tono: async () => {
    const { data, error } = await db.from('ajustes').select('tono_ia').maybeSingle()
    if (error) console.warn('alexa/tono', error.message)
    return data?.tono_ia ?? 'formal'
  },
  datosIA,
  leer: async (id: number) => ok(await db.from('analisis_ia').select('id,creado,estado,resumen').eq('id', id).maybeSingle()),
  ultimo: async () =>
    ok(await db.from('analisis_ia').select('id,creado,resumen').eq('estado', 'listo').order('creado', { ascending: false }).limit(1).maybeSingle()),
  pendiente: async () =>
    ok(await db.from('analisis_ia').select('id').eq('estado', 'pendiente')
      .gte('creado', new Date(Date.now() - VIGENCIA_MS).toISOString()).order('creado', { ascending: false }).limit(1).maybeSingle()),
  enviadosHoy: async () => {
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
    const { count, error } = await db.from('analisis_ia').select('id', { count: 'exact', head: true }).eq('origen', 'alexa').gte('creado', `${hoy}T00:00:00-05:00`)
    if (error) throw new Error(error.message)
    return count ?? 0
  },
  catalogos: async () => {
    const [cuentas, categorias] = await Promise.all([
      db.from('cuentas').select('id,nombre').eq('activa', true).order('orden'),
      db.from('categorias').select('id,nombre,tipo').eq('activa', true).order('nombre'),
    ])
    return { cuentas: ok(cuentas), categorias: ok(categorias) }
  },
  hoy: () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }),
  hora: () => new Date().toLocaleTimeString('en-GB', { timeZone: 'America/Bogota', hour: '2-digit', minute: '2-digit' }),
  horario: async (desde: string, hasta: string) =>
    ok(await db.from('horario').select('fecha,libre,entrada,salida').gte('fecha', desde).lte('fecha', hasta).order('fecha'))
      .map((d: Record<string, string>) => ({ ...d, entrada: d.entrada?.slice(0, 5), salida: d.salida?.slice(0, 5) })),
  // PGRST202: la función todavía no existe en la base (migración sin aplicar).
  plan: async () => {
    const { data, error } = await db.rpc('plan_dinero')
    if (error?.code === 'PGRST202') return null
    return ok({ data, error })
  },
  // Valores, conceptos y ajustes de la nómina, los mismos que lee la app (getNomina en src/lib/data.js).
  nomina: async () => {
    const [parametros, conceptos, ajustes, config] = await Promise.all([
      db.from('nomina_parametros').select('id,clave,valor,desde'),
      db.from('nomina_conceptos').select('id,nombre,tipo,versiones:nomina_concepto_versiones(id,desde,valor,suma_base,aplica,quincenas,activo)').order('id'),
      db.from('nomina_ajustes').select('concepto_id,quincena,valor'),
      db.from('jornada_config').select('nomina,desfase_pago').maybeSingle(),
    ])
    const c = ok(config)
    return { parametros: ok(parametros), conceptos: ok(conceptos), ajustes: ok(ajustes), opciones: c?.nomina ?? {}, desfase: c?.desfase_pago ?? 1 }
  },
  // Un día de margen antes, como la app, para los turnos que cruzan la medianoche.
  marcaciones: async (desde: string, hasta: string) =>
    ok(await db.from('marcaciones').select('id,entrada,salida,turno,compensatorio')
      .gte('entrada', new Date(Date.parse(`${desde}T00:00:00-05:00`) - 864e5).toISOString()).lte('entrada', `${hasta}T23:59:59-05:00`)),
  // Despensa, lista de compras y recetas: las mismas tablas y funciones de la app.
  despensa: async () => ok(await db.from('despensa').select('nombre,cantidad,unidad,vence,seccion').order('nombre')),
  compras: async () => ok(await db.from('mercado').select('nombre,cantidad,unidad,seccion,para,comprado').order('nombre')),
  recetas: async () => ok(await db.from('recetas').select('id,nombre,datos,favorita,elegida,paso,hechos,chat').order('id', { ascending: false }).limit(200)),
  buscarRecetas: async (pedido: { modo: string } & Record<string, unknown>) => {
    // @ts-ignore EdgeRuntime solo existe en Supabase
    EdgeRuntime.waitUntil(guardarRecetas(pedido))
  },
  elegirReceta: async (id: number) => ok(await db.rpc('elegir_receta', { p_id: id })),
  guardarAvance: async (id: number, avance: { paso: number; hechos?: number[] }) => ok(await db.from('recetas').update(avance).eq('id', id)),
  preparadas: async () => ok(await db.from('recetas_preparadas').select('nombre,fecha').order('fecha', { ascending: false }).order('id', { ascending: false }).limit(30)),
  marcarPreparada: async (id: number) => ok(await db.rpc('marcar_preparada', { p_id: id })),
  ajustarReceta: async (receta: Receta, mensaje: string, hay: unknown[], t: number) => {
    // @ts-ignore EdgeRuntime solo existe en Supabase
    EdgeRuntime.waitUntil(conversarReceta(receta, mensaje, hay, t))
  },
  marcarFavorita: async (id: number) => ok(await db.from('recetas').update({ favorita: true }).eq('id', id)),
  agregarCompras: async (items: unknown[]) => ok(await db.rpc('agregar_mercado', { p_items: items })),
  viajes: async () => ok(await db.from('viajes').select('*').order('id', { ascending: false }).limit(20)),
  crearViaje: async ({ origen, destino, alias = null, ida, regreso = null, transporte = null }: Record<string, unknown>) =>
    ok(await db.from('viajes').insert({ origen, destino, alias, ida, regreso, transporte }).select('id').single()),
  hayBusqueda: () => Boolean(env('DEEPSEEK_API_KEY') || env('DEEPSEEK_KEY')),
  buscarPasajes: async (id: number, viaje: Record<string, unknown>) => {
    if (!env('DEEPSEEK_API_KEY') && !env('DEEPSEEK_KEY')) return false
    ok(await db.from('viajes').update({ estado: 'pendiente' }).eq('id', id))
    // @ts-ignore EdgeRuntime solo existe en Supabase
    EdgeRuntime.waitUntil(guardarPasajes(id, viaje))
    return true
  },
  guardarPrecio: async (id: number, precio: number, transporte: string | null) => ok(await db.from('viajes').update({ precio, transporte }).eq('id', id)),
  // Si no se puede comprobar el PIN, la solicitud falla: nunca se responde sin él.
  estadoPin: async () => ok(await db.rpc('estado_pin_alexa')),
  verificarPin: async (pin: string) => ok(await db.rpc('verificar_pin_alexa', { p_pin: pin })),
  deudas: async () => ok(await db.from('v_deudas').select('tercero,direccion,pendiente,estado,fecha_limite')),
  terceros: async () => ok(await db.from('terceros').select('nombre')),
  metas: async () => ok(await db.from('metas').select('nombre,objetivo,ahorrado,activa')),
  // Igual que la app: los movimientos de deudas y las transferencias no cuentan como ingresos ni gastos.
  movimientos: async (desde: string, hasta: string) => {
    const filas = []
    for (let i = 0; ; i += 1000) {
      const pagina = ok(await db.from('movimientos').select('tipo,monto,categoria_id').is('deuda_id', null).neq('tipo', 'transferencia')
        .gte('fecha', desde).lte('fecha', hasta).order('id').range(i, i + 999))
      filas.push(...pagina)
      if (pagina.length < 1000) return filas
    }
  },
  ultimosMovimientos: async (tipo: string | null, cuantos: number, rango: { desde: string; hasta: string } | null) => {
    let q = db.from('v_movimientos').select('fecha,tipo,monto,categoria,cuenta,cuenta_destino,tercero').order('fecha', { ascending: false }).order('id', { ascending: false }).limit(cuantos)
    if (rango) q = q.gte('fecha', rango.desde).lte('fecha', rango.hasta)
    if (tipo) q = q.eq('tipo', tipo).is('deuda_id', null)
    return ok(await q)
  },
  // La fecha la pone la base (hoy en Colombia).
  registrar: async ({ tipo, monto, categoria_id, cuenta_id, descripcion = null }: Record<string, unknown>) =>
    ok(await db.from('movimientos').insert({ tipo, monto, categoria_id, cuenta_id, descripcion, origen: 'alexa' }).select('id').single()),
  // El más nuevo es el último que se registró, aunque tenga otra fecha.
  recientes: async (tipo: string | null) => {
    const q = db.from('v_movimientos').select('id,fecha,tipo,monto,categoria,cuenta').is('deuda_id', null).order('id', { ascending: false }).limit(20)
    return ok(await (tipo ? q.eq('tipo', tipo) : q.neq('tipo', 'transferencia')))
  },
  // El monto leído en voz alta debe seguir igual: si alguien lo cambió en la app, no se toca nada.
  borrar: async ({ id, monto }: Record<string, number>) =>
    ok(await db.from('movimientos').delete().eq('id', id).eq('monto', monto).is('deuda_id', null).select('id')).length === 1,
  cambiarMonto: async ({ id, monto }: Record<string, number>, nuevo: number) =>
    ok(await db.from('movimientos').update({ monto: nuevo }).eq('id', id).eq('monto', monto).is('deuda_id', null).select('id')).length === 1,
  cierre: async (atras: number | null) => {
    const { data, error } = await db.rpc('cierre_quincena', { p_atras: atras })
    if (error?.code === 'PGRST202') return null
    return ok({ data, error })
  },
  iniciar: async (datos: unknown, tono: string) => {
    const fila = ok(await db.from('analisis_ia').insert({ origen: 'alexa', datos_enviados: datos }).select('id').single())
    // Sigue corriendo aunque ya le hayamos respondido a Alexa.
    // @ts-ignore EdgeRuntime solo existe en Supabase
    EdgeRuntime.waitUntil(consultarDeepSeek(fila.id, datos, tono))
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

  // Para diagnosticar fallas de voz: qué clase de solicitud llegó, nunca lo que se dijo.
  console.log('alexa/solicitud', cuerpo.request?.type, cuerpo.request?.intent?.name ?? '', cuerpo.request?.locale, cuerpo.session?.new ? 'nueva' : 'abierta', cuerpo.session?.attributes?.paso ?? '')
  try {
    return Response.json(await atender(cuerpo, deps, inicio))
  } catch (e) {
    console.error('alexa', e)
    return Response.json(decir('No pude atender la solicitud en este momento. Inténtelo de nuevo más tarde.'))
  }
})
