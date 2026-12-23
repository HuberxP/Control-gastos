// Lógica de la skill de Alexa, sin red ni base de datos: todo lo externo llega en `deps`.
// Así se puede probar en Node con datos simulados (scripts/probar-alexa.mjs).
//
// deps = {
//   resumen(): saldos y totales del mes (función SQL resumen())
//   datosIA(): totales anonimizados que se enviarían a DeepSeek
//   pendiente(), ultimo(), leer(id), enviadosHoy(): consultas a la tabla analisis_ia
//   iniciar(datos): crea la fila, lanza la consulta a DeepSeek en segundo plano y devuelve { id }
//   esperar(ms), ahora()
// }

export const MESES = 3
export const MAX_ENVIOS_DIA = 10
// Alexa corta a los ~8 s contados desde la solicitud; dejamos margen para la red.
const LIMITE_MS = 5500
const PAUSA_MS = 400

const CONSENTIMIENTO =
  `Para el análisis enviaré a DeepSeek sus totales de los últimos ${MESES} meses por categoría, su saldo, topes, metas y deudas, sin nombres de personas ni descripciones. ¿Autoriza este envío?`
const AYUDA = 'Puede pedirme su saldo, el saldo por cuenta, un análisis nuevo o su último análisis. ¿Qué desea?'

// Sin separador de miles: Alexa lee bien 1234567, pero puede leer mal 1.234.567 según el idioma.
export const pesos = (n) => {
  const v = Math.round(Number(n) || 0)
  return `${v < 0 ? 'menos ' : ''}${Math.abs(v)} ${Math.abs(v) === 1 ? 'peso' : 'pesos'}`
}

// Convierte la respuesta de la IA en texto apto para voz (sin Markdown ni símbolos) y la acorta.
export function paraVoz(texto, max = 1300) {
  const t = String(texto ?? '')
    .replace(/\$\s*(\d{1,3}(?:[.,]\d{3})+|\d+)(?:\s*(?:COP|pesos))?/gi, (_, n) => `${n.replace(/[.,]/g, '')} pesos`)
    .replace(/\b\d{1,3}(?:[.,]\d{3})+\b/g, (n) => n.replace(/[.,]/g, ''))
    .replace(/^\s*(?:#+|[-*•]|\d+[.)])\s+/gm, '')
    .replace(/[*_`#<>|]/g, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/%/g, ' por ciento')
    .replace(/([^.:;!?\s])\s*\n+/g, '$1. ')
    .replace(/\s+/g, ' ')
    .trim()
  if (t.length <= max) return t
  const corte = t.slice(0, max)
  const fin = Math.max(corte.lastIndexOf('. '), corte.lastIndexOf('? '), corte.lastIndexOf('! '))
  return fin > 0 ? corte.slice(0, fin + 1) : `${corte.slice(0, corte.lastIndexOf(' '))}.`
}

// Mismos datos que muestra el Asesor IA de la app, pero sin el nombre de las metas ni el perfil
// (el perfil solo existe en el navegador y por voz no hay vista previa).
export function anonimizar({ resumen, movimientos, categorias, deudas, metas }) {
  const nombres = Object.fromEntries(categorias.map((c) => [c.id, c.nombre]))
  const meses = {}
  for (const m of movimientos) {
    if (m.deuda_id != null || m.tipo === 'transferencia') continue
    const mes = (meses[m.fecha.slice(0, 7)] ??= { ingresos: 0, egresos: 0, por_categoria: {} })
    const monto = Number(m.monto)
    if (m.tipo === 'ingreso') mes.ingresos += monto
    if (m.tipo === 'egreso') {
      const n = nombres[m.categoria_id] || 'Sin categoría'
      mes.egresos += monto
      mes.por_categoria[n] = (mes.por_categoria[n] || 0) + monto
    }
  }
  return {
    moneda: 'COP',
    fecha_hoy: resumen.hoy,
    meses,
    saldo_total: resumen.saldo_total,
    gasto_diario_promedio_30d: resumen.gasto_diario,
    gastos_fijos_pendientes: resumen.fijos_pendientes,
    topes_mensuales: resumen.topes.map((t) => ({ categoria: t.categoria, tope: t.tope, gastado_este_mes: t.gastado })),
    deudas: deudas
      .filter((d) => d.estado !== 'saldada' && Number(d.pendiente) > 0)
      .map((d, i) => ({ quien: `Persona ${i + 1}`, direccion: d.direccion, pendiente: d.pendiente, estado: d.estado, fecha_limite: d.fecha_limite })),
    metas_ahorro: metas
      .filter((m) => m.activa)
      .map((m, i) => ({ meta: `Meta ${i + 1}`, objetivo: m.objetivo, ahorrado: m.ahorrado, fecha_limite: m.fecha_limite })),
  }
}

// La solicitud debe ser reciente y venir de esta skill y de la cuenta de Amazon del propietario.
// La firma de Amazon se comprueba antes, en index.ts.
export function autorizada(cuerpo, { skillId, userId }, ahora = Date.now()) {
  const hora = Date.parse(cuerpo?.request?.timestamp)
  if (!(Math.abs(ahora - hora) <= 150_000)) return { ok: false, motivo: 'hora' }
  const sistema = cuerpo?.context?.System
  if (!skillId || sistema?.application?.applicationId !== skillId) return { ok: false, motivo: 'skill' }
  if (!userId || sistema?.user?.userId !== userId) return { ok: false, motivo: 'usuario' }
  return { ok: true }
}

const respuesta = (texto, { seguir = false, repetir, atributos = {} } = {}) => ({
  version: '1.0',
  sessionAttributes: seguir ? atributos : {},
  response: {
    outputSpeech: { type: 'PlainText', text: texto },
    ...(seguir ? { reprompt: { outputSpeech: { type: 'PlainText', text: repetir ?? '¿Desea algo más?' } } } : {}),
    shouldEndSession: !seguir,
  },
})

export const decir = (texto) => respuesta(texto)

const preguntarPermiso = () =>
  respuesta(CONSENTIMIENTO, { seguir: true, repetir: '¿Autoriza el envío a DeepSeek? Diga sí o no.', atributos: { paso: 'permiso' } })

function leerAnalisis(a, hoy) {
  const fecha = new Date(a.creado).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
  const [, mes, dia] = fecha.split('-').map(Number)
  const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
  const cuando = fecha === hoy ? 'Análisis de hoy.' : `Análisis del ${dia} de ${MES[mes - 1]}.`
  return respuesta(`${cuando} ${paraVoz(a.resumen)}`)
}

// Espera el resultado sin pasarse del tiempo de Alexa. Si no alcanza, ofrece volver a intentar.
async function esperarAnalisis(id, inicio, deps, hoy) {
  for (;;) {
    const a = await deps.leer(id)
    if (a?.estado === 'listo') return leerAnalisis(a, hoy)
    if (!a || a.estado === 'error') return respuesta('DeepSeek no pudo completar el análisis. Inténtelo de nuevo más tarde.')
    if (deps.ahora() - inicio + PAUSA_MS >= LIMITE_MS) break
    await deps.esperar(PAUSA_MS)
  }
  return respuesta('DeepSeek todavía está preparando el análisis. ¿Quiere que revise si ya está listo?', {
    seguir: true,
    repetir: 'Diga sí para revisar, o pídame más tarde su último análisis.',
    atributos: { paso: 'escuchar', id },
  })
}

export async function atender(cuerpo, deps, inicio = deps.ahora()) {
  const { request, session } = cuerpo
  const atributos = session?.attributes ?? {}
  const hoy = new Date(deps.ahora()).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })

  if (request.type === 'SessionEndedRequest') return { version: '1.0', response: {} }
  if (request.type === 'LaunchRequest') return respuesta(`Hola. ${AYUDA}`, { seguir: true, repetir: AYUDA })
  if (request.type !== 'IntentRequest') return respuesta('No puedo atender esa solicitud.')

  switch (request.intent.name) {
    case 'SaldoIntent': {
      const r = await deps.resumen()
      const fijos = Number(r.fijos_pendientes) > 0
        ? ` Tiene ${pesos(r.fijos_pendientes)} en gastos fijos pendientes, así que le quedan disponibles ${pesos(r.saldo_libre)}.`
        : ''
      return respuesta(`Su saldo total es ${pesos(r.saldo_total)}.${fijos}`)
    }
    case 'CuentasIntent': {
      const { cuentas } = await deps.resumen()
      if (!cuentas.length) return respuesta('No tiene cuentas activas.')
      return respuesta(`${cuentas.map((c) => `${c.nombre}: ${pesos(c.saldo)}`).join('. ')}.`)
    }
    case 'AnalisisIntent': {
      // Si ya hay uno en camino (ya autorizado), no se pide permiso ni se envía otra vez.
      const enCurso = await deps.pendiente()
      if (enCurso) return esperarAnalisis(enCurso.id, inicio, deps, hoy)
      if ((await deps.enviadosHoy()) >= MAX_ENVIOS_DIA) return respuesta('Ya se alcanzó el máximo de análisis por hoy. Puede pedirme su último análisis.')
      return preguntarPermiso()
    }
    case 'UltimoAnalisisIntent': {
      const enCurso = await deps.pendiente()
      if (enCurso) return esperarAnalisis(enCurso.id, inicio, deps, hoy)
      const a = await deps.ultimo()
      return a ? leerAnalisis(a, hoy) : respuesta('Todavía no tiene análisis guardados. Pídame un análisis nuevo.', { seguir: true })
    }
    case 'AMAZON.YesIntent': {
      if (atributos.paso === 'permiso') {
        // Un "sí" repetido no debe producir un segundo envío.
        const enCurso = await deps.pendiente()
        const { id } = enCurso ?? (await deps.iniciar(await deps.datosIA()))
        return esperarAnalisis(id, inicio, deps, hoy)
      }
      if (atributos.paso === 'escuchar') return esperarAnalisis(atributos.id, inicio, deps, hoy)
      return respuesta(AYUDA, { seguir: true, repetir: AYUDA })
    }
    case 'AMAZON.NoIntent':
      if (atributos.paso === 'permiso') return respuesta('De acuerdo, no envié ningún dato.')
      if (atributos.paso === 'escuchar') return respuesta('De acuerdo. Cuando quiera, pídame su último análisis.')
      return respuesta('De acuerdo. Hasta luego.')
    case 'AMAZON.StopIntent':
    case 'AMAZON.CancelIntent':
    case 'AMAZON.NavigateHomeIntent':
      return respuesta('Hasta luego.')
    case 'AMAZON.HelpIntent':
      return respuesta(AYUDA, { seguir: true, repetir: AYUDA })
    default:
      // Si no entendió la respuesta al permiso, vuelve a preguntar: nunca se asume un sí.
      if (atributos.paso === 'permiso') return preguntarPermiso()
      return respuesta(`No le entendí. ${AYUDA}`, { seguir: true, repetir: AYUDA })
  }
}
