// Lógica de la skill de Alexa, sin red ni base de datos: todo lo externo llega en `deps`.
// Así se puede probar en Node con datos simulados (scripts/probar-alexa.mjs).
//
// deps = {
//   resumen(): saldos y totales del mes (función SQL resumen())
//   datosIA(meses): totales anonimizados que se enviarían a DeepSeek
//   pendiente(), ultimo(), leer(id), enviadosHoy(): consultas a la tabla analisis_ia
//   tono(): 'formal' o 'cercano' (Ajustes → Perfil IA)
//   catalogos(): { cuentas, categorias } activas
//   deudas(), terceros(), metas(), movimientos(desde, hasta), ultimosMovimientos(tipo, cuantos, rango): lecturas para las preguntas libres
//   hoy(), hora(): fecha y hora ('HH:MM') en Colombia
//   horario(desde, hasta): días planeados, por fecha
//   plan(): resultado de plan_dinero(), o null si esa función no existe todavía
//   configLaboral(), marcaciones(desde, hasta): para estimar la quincena
//   estadoPin(): 'sin_pin', 'activo' o 'bloqueado'; verificarPin(pin): 'ok', 'mal' o 'bloqueado'
//   recientes(tipo): últimos gastos e ingresos registrados, del más nuevo al más viejo (sin deudas ni transferencias)
//   borrar(mov), cambiarMonto(mov, monto): devuelven false si el movimiento ya no existe o cambió
//   cierre(atras): resultado de cierre_quincena(), o null si esa función no existe todavía
//   registrar(mov): guarda { tipo, monto, categoria_id, cuenta_id, descripcion } con fecha de hoy
//   iniciar(datos, tono): crea la fila, lanza la consulta a DeepSeek en segundo plano y devuelve { id }
//   (lo de cocinar y mercar está descrito en cocina.js, y lo de viajar en viaje.js)
//   interpretarIA(texto): el JSON con que DeepSeek identifica la pregunta, o null si falla o está apagado
//   esperar(ms), ahora()
// }

import { conDeuda, descripcionDicha, diceTotal, enumerar, faltaPersona, faltaSemana, fechaVoz, interpretar, mencionadas, mesesDichos, montoNuevo, numero, palabras, pinDictado, quiereGuardado, quiereNuevo, responder, resumenHorario, semanaDicha } from './preguntas.js'
import { leerInterpretacion, sePuedeEnviar } from './ia.js'
import { atenderCocina, esDuda, PASOS_COCINA } from './cocina.js'
import { separarRegano } from './regano.js'
import { atenderViaje, PASOS_VIAJE } from './viaje.js'

// Periodos que se pueden analizar: 1 son los últimos 30 días; 3 y 6 cuentan el mes en curso.
export const MESES = 3
export const nombrePeriodo = (meses) => (meses === 1 ? 'el último mes' : `los últimos ${meses} meses`)
export const MAX_ENVIOS_DIA = 10
// Alexa corta a los ~8 s contados desde la solicitud; dejamos margen para la red.
const LIMITE_MS = 5500
const PAUSA_MS = 400

const DATOS_ENVIADOS = (tus, meses) =>
  `${tus} totales ${meses === 1 ? 'del último mes' : `de ${nombrePeriodo(meses)}`} por categoría, ${tus.replace(/s$/, '')} saldo, topes, metas y deudas, sin nombres de personas ni descripciones`

// Lo que dice Alexa en cada tono. El permiso informa exactamente lo mismo en los dos.
const TEXTOS = {
  formal: {
    saludo: 'Hola, soy Airi. ¿Qué desea?',
    queDesea: '¿Qué desea?',
    estimado: (dias) => `Tenga en cuenta que esto no está guardado y es una estimación según su ciclo de turnos${dias && `: ${dias}`}.`,
    burla: null, // sin chistes en este tono
    diga: 'Lo escucho. Diga la pregunta completa, por ejemplo: cuánto tengo en Nequi.',
    totalOPersona: (dir, nombres) => `¿Quiere el total o lo de una sola persona? ${dir === 'debo' ? 'Le debe a' : 'Le deben'} ${nombres}.`,
    cualSemana: '¿De esta semana, de la pasada o de la próxima?',
    ayuda: 'Pregúnteme con sus palabras por su saldo, quién le debe, a quién le debe, sus gastos, ingresos, metas, horario de trabajo, descansos, el pago de la quincena, qué cocinar o su lista de compras. También puedo registrar, corregir o borrar un gasto o un ingreso, decirle cómo cerró la quincena o hacer un análisis. ¿Qué desea?',
    algoMas: '¿Desea algo más?',
    sinDeudaCon: 'No encontré una deuda pendiente así con esa persona.',
    te: 'le', estas: 'está', teToco: 'le tocó', Te: 'Le', tu: 'su', has: 'ha', tienes: 'tiene', Tienes: 'Tiene', debes: 'debe', Debes: 'Debe', llevas: 'lleva', entras: 'entra', sales: 'sale', descansas: 'descansa', trabajas: 'trabaja', trabajaste: 'trabajó', descansaste: 'descansó', Puedes: 'Puede',
    permiso: (meses) => `Para el análisis enviaré a DeepSeek ${DATOS_ENVIADOS('sus', meses)}. ¿Autoriza este envío?`,
    cualAnalisis: (fecha) => `Tiene un análisis guardado ${fecha}. ¿Quiere ese o uno nuevo?`,
    cualPeriodo: '¿Del último mes, de los últimos tres meses o de los últimos seis?',
    pedirDescripcion: '¿Qué descripción le pongo? Si no quiere, diga ninguna.',
    repetirPermiso: '¿Autoriza el envío a DeepSeek? Diga sí o no.',
    saldo: (total) => `Su saldo total es ${total}.`,
    fijos: (fijos, libre) => ` Tiene ${fijos} en gastos fijos pendientes, así que le quedan disponibles ${libre}.`,
    sinCuentas: 'No tiene cuentas activas.',
    sinCuenta: 'No reconocí esa cuenta. Estas son las que tiene.',
    limite: 'Ya se alcanzó el máximo de análisis por hoy. Puede pedirme su último análisis.',
    sinAnalisis: 'Todavía no tiene análisis guardados. Pídame un análisis nuevo.',
    preparando: 'DeepSeek todavía está preparando el análisis. ¿Quiere que revise si ya está listo?',
    repetirPreparando: 'Diga sí para revisar, o pídame más tarde su último análisis.',
    falloIA: 'DeepSeek no pudo completar el análisis. Inténtelo de nuevo más tarde.',
    noEnviado: 'De acuerdo, no envié ningún dato.',
    despues: 'De acuerdo. Cuando quiera, pídame su último análisis.',
    listo: 'De acuerdo. Hasta luego.',
    adios: 'Hasta luego.',
    noEntendi: 'No le entendí. ¿Me lo repite?',
    entendi: (pregunta) => `Le entendí: ${pregunta}.`,
    sinNombre: (nombre, donde) => `No encontré ${nombre} entre sus ${donde}. ¿Me lo repite?`,
    pedirMonto: (que) => `¿De cuánto es el ${que}?`,
    pedirCategoria: '¿En qué categoría?',
    pedirCuenta: (que) => (que === 'gasto' ? '¿De qué cuenta salió?' : '¿A qué cuenta entró?'),
    noEncontrada: (opciones) => `No encontré esa opción. Tiene: ${opciones}. ¿Cuál es?`,
    confirmar: (mov) => `Voy a registrar ${mov}, con fecha de hoy. ¿Lo confirma?`,
    registrado: (mov) => `Listo, registré ${mov}.`,
    noRegistrado: 'De acuerdo, no registré nada.',
    confirmarBorrar: (mov) => `Voy a borrar ${mov}. No se puede deshacer. ¿Lo confirma?`,
    confirmarMonto: (mov, monto) => `Voy a cambiar ${mov}. Quedaría en ${monto}. ¿Lo confirma?`,
    pedirValor: (mov) => `Es ${mov}. ¿Cuál es el valor correcto?`,
    borrado: (mov) => `Listo, borré ${mov}.`,
    corregido: (monto) => `Listo, quedó en ${monto}.`,
    noCambiado: 'De acuerdo, no cambié nada.',
    sinMovimiento: 'No encontré ese movimiento. Solo puedo corregir gastos e ingresos recientes.',
    soloUno: 'Solo puedo corregir un movimiento a la vez. Diga, por ejemplo: borra el último gasto.',
    falloCambio: 'No pude hacer el cambio. Revise el movimiento en la aplicación.',
    pedirPin: 'Para eso necesito su PIN de 4 dígitos. ¿Cuál es?',
    pinNoEntendido: 'No le entendí el PIN. Dígalo número por número, por ejemplo: uno, dos, tres, cuatro.',
    pinMal: 'Ese PIN no es correcto. Dígalo otra vez.',
    pinBloqueado: 'El PIN está bloqueado por varios intentos fallidos. Espere 15 minutos o cámbielo en la aplicación.',
    falloRegistro: 'No pude guardar el movimiento. Revise en la aplicación antes de intentarlo de nuevo.',
  },
  cercano: {
    saludo: '¡Quiubo! Soy Airi. ¿Qué hacemos?',
    queDesea: '¿Qué hacemos?',
    estimado: (dias) => `Ojo, esto no lo tienes guardado y es un cálculo según tu ciclo de turnos${dias && `: ${dias}`}.`,
    // Huber pidió este humor para los fines de semana de 12 horas, cuando cubre a un compañero.
    burla: {
      turno: ['como un burro, para cubrir al baboso que descansa ese fin de semana', 'camellando como una mula mientras el baboso de turno duerme', 'sudando la gota gorda para que otro baboso ande de paseo'],
      descanso: ['que esta vez el burro sea otro', 'y que camelle el otro baboso', 'bien merecido, que le toque a otro baboso'],
    },
    diga: 'Te escucho. Dime la pregunta completa, por ejemplo: cuánto tengo en Nequi.',
    totalOPersona: (dir, nombres) => `¿Quieres saber el total o lo de una sola persona? ${dir === 'debo' ? 'Le debes a' : 'Te deben'} ${nombres}.`,
    cualSemana: '¿La de esta semana, la pasada o la próxima?',
    ayuda: 'Pregúntame como quieras: tu saldo, quién te debe, a quién le debes, en qué se te va la plata, cómo van tus metas, tu horario, tus descansos, cuánto te llega de quincena, qué cocinar o qué falta por comprar. También te anoto, corrijo o borro un gasto o un ingreso, te digo cómo cerró la quincena o te hago un análisis. ¿Qué hacemos?',
    algoMas: '¿Algo más?',
    sinDeudaCon: 'No encontré ninguna deuda pendiente así con esa persona.',
    te: 'te', estas: 'estás', teToco: 'te tocó', Te: 'Te', tu: 'tu', has: 'has', tienes: 'tienes', Tienes: 'Tienes', debes: 'debes', Debes: 'Debes', llevas: 'llevas', entras: 'entras', sales: 'sales', descansas: 'descansas', trabajas: 'trabajas', trabajaste: 'trabajaste', descansaste: 'descansaste', Puedes: 'Puedes',
    permiso: (meses) => `Listo. Para el análisis le mando a DeepSeek ${DATOS_ENVIADOS('tus', meses)}. ¿Me autorizas a enviarlos?`,
    cualAnalisis: (fecha) => `Tengo un análisis guardado ${fecha}. ¿Te leo ese o hago uno nuevo?`,
    cualPeriodo: '¿Del último mes, de los últimos tres meses o de los últimos seis?',
    pedirDescripcion: '¿Qué descripción le pongo? Si no quieres, dime ninguna.',
    repetirPermiso: '¿Me autorizas a enviar los datos a DeepSeek? Dime sí o no.',
    saldo: (total) => `Mira, en total tienes ${total}.`,
    fijos: (fijos, libre) => ` Pero ojo, te faltan por pagar ${fijos} en gastos fijos, así que libres te quedan ${libre}.`,
    sinCuentas: 'Todavía no tienes cuentas activas.',
    sinCuenta: 'Uy, no reconocí esa cuenta. Estas son las que tienes.',
    limite: 'Por hoy ya hicimos el máximo de análisis. Si quieres, te leo el último.',
    sinAnalisis: 'Todavía no tienes análisis guardados. Pídeme uno nuevo y lo hacemos.',
    preparando: 'Dame un momentico, que DeepSeek todavía está armando el análisis. ¿Miro si ya está listo?',
    repetirPreparando: 'Dime sí para mirar, o más tarde me pides tu último análisis.',
    falloIA: 'Uy, qué pena, DeepSeek no pudo terminar el análisis. Intentémoslo más tarde.',
    noEnviado: 'Dale, no pasa nada. No envié ningún dato.',
    despues: 'Dale. Cuando quieras, me pides tu último análisis.',
    listo: 'Listo, hablamos.',
    adios: 'Listo, hablamos. ¡Que te vaya bien!',
    noEntendi: 'Uy, no te entendí. ¿Me lo repites?',
    entendi: (pregunta) => `Te entendí: ${pregunta}.`,
    sinNombre: (nombre, donde) => `Uy, no encontré ${nombre} entre tus ${donde}. ¿Me lo repites?`,
    pedirMonto: (que) => `Dale. ¿De cuánto fue el ${que}?`,
    pedirCategoria: '¿Y en qué categoría lo pongo?',
    pedirCuenta: (que) => (que === 'gasto' ? '¿De qué cuenta salió la plata?' : '¿A qué cuenta entró la plata?'),
    noEncontrada: (opciones) => `Uy, esa no la tengo. Tienes: ${opciones}. ¿Cuál es?`,
    confirmar: (mov) => `Voy a anotar ${mov}, con fecha de hoy. ¿Lo guardo?`,
    registrado: (mov) => `¡Listo! Ya quedó anotado ${mov}.`,
    noRegistrado: 'Dale, no anoté nada.',
    confirmarBorrar: (mov) => `Voy a borrar ${mov}. Ojo, no se puede deshacer. ¿Lo borro?`,
    confirmarMonto: (mov, monto) => `Voy a cambiar ${mov}. Quedaría en ${monto}. ¿Lo cambio?`,
    pedirValor: (mov) => `Es ${mov}. ¿Cuánto era en realidad?`,
    borrado: (mov) => `¡Listo! Borré ${mov}.`,
    corregido: (monto) => `¡Listo! Quedó en ${monto}.`,
    noCambiado: 'Dale, no cambié nada.',
    sinMovimiento: 'Uy, no encontré ese movimiento. Solo puedo corregir gastos e ingresos recientes.',
    soloUno: 'Solo puedo corregir uno a la vez. Dime, por ejemplo: borra el último gasto.',
    falloCambio: 'Uy, qué pena, no pude hacer el cambio. Mira el movimiento en la aplicación.',
    pedirPin: 'Dale, pero primero dime tu PIN de 4 dígitos.',
    pinNoEntendido: 'Uy, no te entendí el PIN. Dímelo número por número, por ejemplo: uno, dos, tres, cuatro.',
    pinMal: 'Ese PIN no es. Dímelo otra vez.',
    pinBloqueado: 'El PIN quedó bloqueado por varios intentos fallidos. Espera 15 minutos o cámbialo en la aplicación.',
    falloRegistro: 'Uy, qué pena, no pude guardarlo. Mira en la aplicación antes de intentarlo otra vez.',
  },
}
export const textos = (tono) => TEXTOS[tono === 'cercano' ? 'cercano' : 'formal']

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
export function anonimizar({ resumen, movimientos, categorias, deudas, metas, periodo = MESES }) {
  const nombres = Object.fromEntries(categorias.map((c) => [c.id, c.nombre]))
  const meses = {}
  for (const m of movimientos) {
    if (m.deuda_id != null || m.tipo === 'transferencia') continue
    const mes = (meses[periodo === 1 ? 'ultimos_30_dias' : m.fecha.slice(0, 7)] ??= { ingresos: 0, egresos: 0, por_categoria: {} })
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
    periodo: periodo === 1 ? 'los últimos 30 días' : nombrePeriodo(periodo),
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

const respuesta = (texto, { seguir = false, repetir = texto, atributos = {} } = {}) => ({
  version: '1.0',
  sessionAttributes: seguir ? atributos : {},
  response: {
    outputSpeech: { type: 'PlainText', text: texto },
    ...(seguir ? { reprompt: { outputSpeech: { type: 'PlainText', text: repetir } } } : {}),
    shouldEndSession: !seguir,
  },
})

export const decir = (texto) => respuesta(texto)

const preguntarPermiso = (t, meses = MESES) =>
  respuesta(t.permiso(meses), { seguir: true, repetir: t.repetirPermiso, atributos: { paso: 'permiso', meses } })

const preguntarPeriodo = (t) => respuesta(t.cualPeriodo, { seguir: true, atributos: { paso: 'periodo' } })
const preguntarAnalisis = (t, a, hoy) => {
  const fecha = fechaBogota(a.creado)
  return respuesta(t.cualAnalisis(fecha === hoy ? 'de hoy' : `del ${fechaVoz(fecha)}`), { seguir: true, atributos: { paso: 'analisis' } })
}

// "Hazme un análisis": ofrece el guardado antes de gastar en otro. Uno nuevo necesita el periodo y el permiso.
async function pedirAnalisis(texto, nuevo, deps, inicio, hoy, t) {
  // Si ya hay uno en camino (ya autorizado), no se pide permiso ni se envía otra vez.
  const enCurso = await deps.pendiente()
  if (enCurso) return esperarAnalisis(enCurso.id, inicio, deps, hoy, t)
  const meses = mesesDichos(texto)
  const guardado = nuevo || meses ? null : await deps.ultimo()
  if (guardado) return preguntarAnalisis(t, guardado, hoy)
  if ((await deps.enviadosHoy()) >= MAX_ENVIOS_DIA) return respuesta(t.limite)
  return meses ? preguntarPermiso(t, meses) : preguntarPeriodo(t)
}

const preguntarSemana = (t, dato) =>
  respuesta(t.cualSemana, { seguir: true, atributos: { paso: 'semana', dato } })

// Los nombres con deuda se le pasan a Alexa solo durante la conversación, para que los reconozca mejor al dictarlos.
// Alexa admite 100 entre nombres y sinónimos: sin «a Juan» como sinónimo, esa respuesta no llega como texto.
function preguntarPersona(t, direccion, nombres) {
  const r = respuesta(t.totalOPersona(direccion, enumerar(nombres)), { seguir: true, atributos: { paso: 'deuda', direccion } })
  r.response.directives = [{ type: 'Dialog.UpdateDynamicEntities', updateBehavior: 'REPLACE', types: [{ name: 'TEXTO', values: nombres.slice(0, 25).map((value) => ({ name: { value, synonyms: [`a ${value}`, `de ${value}`, `con ${value}`] } })) }] }]
  return r
}

const fechaBogota = (f) => new Date(f).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
function leerAnalisis(a, hoy) {
  const fecha = fechaBogota(a.creado)
  const cuando = fecha === hoy ? 'Análisis de hoy.' : `Análisis del ${fechaVoz(fecha)}.`
  // Los análisis hechos en la app son más largos: se acorta el análisis, nunca el regaño del final.
  return respuesta([cuando, ...separarRegano(a.resumen).map((x) => paraVoz(x))].filter(Boolean).join(' '))
}

// Espera el resultado sin pasarse del tiempo de Alexa. Si no alcanza, ofrece volver a intentar.
async function esperarAnalisis(id, inicio, deps, hoy, t) {
  for (;;) {
    const a = await deps.leer(id)
    if (a?.estado === 'listo') return leerAnalisis(a, hoy)
    if (!a || a.estado === 'error') return respuesta(t.falloIA)
    if (deps.ahora() - inicio + PAUSA_MS >= LIMITE_MS) break
    await deps.esperar(PAUSA_MS)
  }
  return respuesta(t.preparando, {
    seguir: true,
    repetir: t.repetirPreparando,
    atributos: { paso: 'escuchar', id },
  })
}

// ---- Registrar gastos e ingresos ----
const MAX_MONTO = 1_000_000_000

// Busca lo dictado entre las opciones reales de la app. Si hay duda entre varias, devuelve null y se pregunta.
const reconocido = (slot) => slot?.resolutions?.resolutionsPerAuthority?.find((r) => r.status?.code === 'ER_SUCCESS_MATCH')?.values?.[0]?.value?.name
export function buscar(slot, opciones) {
  const lista = opciones.map((o) => ({ o, p: palabras(o.nombre) })).filter(({ p }) => p.length)
  for (const dicho of [slot?.value, reconocido(slot)].map(palabras).filter((p) => p.length)) {
    const exacta = lista.filter(({ p }) => p.join(' ') === dicho.join(' '))
    if (exacta.length === 1) return exacta[0].o
    const parecidas = lista.filter(({ p }) => p.every((x) => dicho.includes(x)) || dicho.every((x) => p.includes(x)))
    if (parecidas.length === 1) return parecidas[0].o
  }
  return null
}

const SIN_CATEGORIA = /^(sin|ninguna|no tiene)\b/i

// Pide el dato que falta: Alexa vuelve a llamar la misma intención con lo que ya se dijo.
// También se guarda en la sesión, por si la respuesta llega como texto libre (PreguntaIntent).
const pedirDato = (tipo, slot, texto, dichos) => {
  const r = respuesta(texto, { seguir: true, atributos: { paso: 'dato', tipo, slot, dichos } })
  const slots = Object.fromEntries(['monto', 'categoria', 'cuenta', ...(tipo === 'egreso' ? ['descripcion'] : [])].map((name) => [name, { name, confirmationStatus: 'NONE', ...(dichos[name] ? { value: dichos[name] } : {}) }]))
  r.response.directives = [{ type: 'Dialog.ElicitSlot', slotToElicit: slot, updatedIntent: { name: tipo === 'egreso' ? 'GastoIntent' : 'IngresoIntent', confirmationStatus: 'NONE', slots } }]
  return r
}

async function prepararMovimiento(tipo, slots = {}, deps, t) {
  const que = tipo === 'egreso' ? 'gasto' : 'ingreso'
  const monto = Number(slots.monto?.value)
  if (!montoValido(monto)) return pedirDato(tipo, 'monto', t.pedirMonto(que), { categoria: slots.categoria?.value, cuenta: slots.cuenta?.value, descripcion: slots.descripcion?.value })
  const dichos = { monto: String(monto), descripcion: slots.descripcion?.value }

  const catalogos = await deps.catalogos()
  if (!catalogos.cuentas.length) return respuesta(t.sinCuentas)

  const categorias = catalogos.categorias.filter((c) => c.tipo === tipo)
  const dicha = slots.categoria?.value
  const sinCategoria = !categorias.length || SIN_CATEGORIA.test(dicha ?? '')
  const categoria = sinCategoria ? null : buscar(slots.categoria, categorias)
  if (!sinCategoria && !categoria) return pedirDato(tipo, 'categoria', dicha ? t.noEncontrada(categorias.map((c) => c.nombre).join(', ')) : t.pedirCategoria, { ...dichos, cuenta: slots.cuenta?.value })
  dichos.categoria = categoria?.nombre ?? 'sin categoría'

  // Solo los gastos: la descripción es opcional, pero siempre se pregunta.
  if (tipo === 'egreso' && !slots.descripcion?.value) return pedirDato(tipo, 'descripcion', t.pedirDescripcion, { ...dichos, cuenta: slots.cuenta?.value })
  const descripcion = tipo === 'egreso' ? descripcionDicha(slots.descripcion.value) : ''

  const cuenta = catalogos.cuentas.length === 1 && !slots.cuenta?.value ? catalogos.cuentas[0] : buscar(slots.cuenta, catalogos.cuentas)
  if (!cuenta) return pedirDato(tipo, 'cuenta', slots.cuenta?.value ? t.noEncontrada(catalogos.cuentas.map((c) => c.nombre).join(', ')) : t.pedirCuenta(que), dichos)

  const texto = `un ${que} de ${pesos(monto)}, ${categoria ? `categoría ${categoria.nombre}` : 'sin categoría'}, ${tipo === 'egreso' ? 'desde' : 'en'} ${cuenta.nombre}${descripcion ? `, descripción: ${descripcion}` : ''}`
  return confirmarMovimiento(t, { paso: 'registrar', texto, mov: { tipo, monto, categoria_id: categoria?.id ?? null, cuenta_id: cuenta.id, ...(descripcion && { descripcion }) } })
}

// Pasos que esperan un sí o un no claros antes de tocar los movimientos.
const POR_CONFIRMAR = ['registrar', 'borrar', 'monto']
const confirmarMovimiento = (t, atributos) => {
  const { paso, texto, monto } = atributos
  return respuesta(paso === 'borrar' ? t.confirmarBorrar(texto) : paso === 'monto' ? t.confirmarMonto(texto, pesos(monto)) : t.confirmar(texto), { seguir: true, atributos })
}

// ---- Corregir un movimiento ya guardado ----
const montoValido = (n) => Number.isInteger(n) && n > 0 && n <= MAX_MONTO

// "Borra el último gasto", "borra el gasto de 20 mil en comida", "cambia el último gasto a 15 mil".
async function prepararCorreccion({ accion, tipo }, texto, deps, t) {
  if (accion === 'varios') return respuesta(t.soloUno, { seguir: true })
  let filas = await deps.recientes(tipo)
  const pedidas = mencionadas(texto, [...new Set(filas.map((m) => m.categoria).filter(Boolean))].map((nombre) => ({ nombre }))).map((c) => c.nombre)
  if (pedidas.length) filas = filas.filter((m) => pedidas.includes(m.categoria))
  if (accion === 'borrar' && numero(texto) != null) filas = filas.filter((m) => Number(m.monto) === numero(texto))
  const m = filas[0]
  if (!m) return respuesta(t.sinMovimiento, { seguir: true })
  const base = {
    mov: { id: m.id, monto: Number(m.monto) },
    texto: `un ${m.tipo === 'egreso' ? 'gasto' : 'ingreso'} de ${pesos(m.monto)}, ${m.categoria ? `categoría ${m.categoria}` : 'sin categoría'}, ${m.tipo === 'egreso' ? 'desde' : 'en'} ${m.cuenta}, del ${fechaVoz(m.fecha)}`,
  }
  if (accion === 'borrar') return confirmarMovimiento(t, { paso: 'borrar', ...base })
  return corregirMonto(montoNuevo(texto), base, t)
}

const corregirMonto = (monto, { mov, texto }, t) =>
  montoValido(monto) && monto !== mov.monto ? confirmarMovimiento(t, { paso: 'monto', mov, texto, monto }) : respuesta(t.pedirValor(texto), { seguir: true, atributos: { paso: 'valor', mov, texto } })

async function corregir({ paso, mov, texto, monto }, deps, t, contestar) {
  try {
    const hecho = await (paso === 'borrar' ? deps.borrar(mov) : deps.cambiarMonto(mov, monto))
    return contestar(!hecho ? t.sinMovimiento : paso === 'borrar' ? t.borrado(texto) : t.corregido(pesos(monto)))
  } catch (e) {
    console.error('alexa/corregir', e)
    return respuesta(t.falloCambio)
  }
}

// Retoma el gasto o ingreso a medio dictar con el dato que se acaba de decir (sin `valor`, vuelve a preguntar).
const seguirMovimiento = ({ tipo, slot, dichos }, valor, deps, t) =>
  prepararMovimiento(tipo, { ...Object.fromEntries(Object.entries(dichos).map(([k, value]) => [k, { value }])), [slot]: { value: valor } }, deps, t)

async function registrar({ mov, texto }, deps, t, contestar) {
  try {
    await deps.registrar(mov)
  } catch (e) {
    console.error('alexa/registrar', e)
    return respuesta(t.falloRegistro)
  }
  return contestar(t.registrado(texto))
}

// "Gasté 20 mil en comida con Nequi" dicho como texto libre: saca de la frase lo que se pueda y pregunta el resto.
async function movimientoLibre(tipo, texto, deps, t) {
  const { cuentas, categorias } = await deps.catalogos()
  const unica = (xs) => (xs.length === 1 ? { value: xs[0].nombre } : undefined)
  return prepararMovimiento(tipo, {
    monto: { value: numero(texto) },
    categoria: unica(mencionadas(texto, categorias.filter((c) => c.tipo === tipo))),
    cuenta: unica(mencionadas(texto, cuentas)),
  }, deps, t)
}

async function atenderPregunta(cuerpo, atributos, deps, inicio, t, contestar, cocinar, viajar) {
  const texto = cuerpo.request.intent.slots?.texto?.value ?? ''
  const q = interpretar(texto)
  // Dentro de un viaje, "no" o "ya" siguen cerrando la conversación.
  const viaje = q?.tema !== 'cerrar' && (await viajar({ texto }, q))
  if (viaje) return viaje
  const cocina = await cocinar({ texto }, q)
  if (cocina) return cocina
  const hoy = fechaBogota(deps.ahora())
  const como = (name) => conversar({ ...cuerpo, request: { ...cuerpo.request, intent: { name } } }, deps, inicio)
  // La descripción es texto libre: aunque parezca una pregunta o un "no", es la respuesta.
  if (atributos.paso === 'dato' && atributos.slot === 'descripcion') return seguirMovimiento(atributos, texto, deps, t)
  // "No", "ya" o "gracias" cierran, y "no recuerdo" enumera las consultas, aunque Alexa los entregue como texto libre.
  // "Listo" a secas puede ser un sí: si hay algo por contestar, se vuelve a preguntar.
  if (q?.tema === 'cerrar' && !(atributos.paso && /^\W*listo\W*$/i.test(texto))) return como('AMAZON.NoIntent')
  // Con un movimiento por confirmar solo sirve un sí o un no claros.
  if (POR_CONFIRMAR.includes(atributos.paso)) return confirmarMovimiento(t, atributos)
  if (atributos.paso === 'valor' && (montoNuevo(texto) != null || !q?.tema)) return corregirMonto(montoNuevo(texto), atributos, t)
  if (q?.tema === 'corregir') return prepararCorreccion(q, texto, deps, t)
  if (atributos.paso === 'dato') {
    const valor = atributos.slot === 'monto' ? numero(texto) : texto
    const r = await seguirMovimiento(atributos, valor, deps, t)
    if (r.sessionAttributes.slot !== atributos.slot || !q?.tema) return r
  }
  if (q?.tema === 'ayuda') return como('AMAZON.HelpIntent')
  // Respuestas a "¿ese o uno nuevo?" y "¿de qué periodo?"
  if (['analisis', 'periodo'].includes(atributos.paso) && (!q?.tema || ['analisis', 'ultimo_analisis'].includes(q.tema))) {
    if (mesesDichos(texto) || quiereNuevo(texto)) return pedirAnalisis(texto, true, deps, inicio, hoy, t)
    if (quiereGuardado(texto)) return como('UltimoAnalisisIntent')
    return atributos.paso === 'periodo' ? preguntarPeriodo(t) : pedirAnalisis('', false, deps, inicio, hoy, t)
  }
  if (atributos.paso === 'semana' && (!q?.tema || (q.tema === 'horario' && !q.dato))) {
    const semana = semanaDicha(texto, deps.hoy())
    if (semana) return contestar(await responder({ tema: 'horario', dato: atributos.dato }, semana, deps, t, pesos))
    if (!q?.tema) return preguntarSemana(t, atributos.dato)
  }
  if (atributos.paso === 'deuda' && (!q?.tema || ['deudas', 'resumen'].includes(q.tema))) {
    const direccion = q?.direccion ?? atributos.direccion
    if (diceTotal(texto) || mencionadas(texto, await deps.terceros()).length) return contestar(await responder({ tema: 'deudas', direccion }, texto, deps, t, pesos))
    if (!q?.tema) return preguntarPersona(t, direccion, await conDeuda(direccion, deps))
  }
  const nombres = await faltaPersona(q, texto, deps)
  if (nombres) return preguntarPersona(t, q.direccion, nombres)
  if (q?.tema === 'horario' && faltaSemana(q, texto, deps.hoy())) return q.dato ? preguntarSemana(t, q.dato) : contestar(await resumenHorario(deps, t))
  if (q?.tema === 'registrar') return movimientoLibre(q.tipo, texto, deps, t)
  if (q?.tema === 'analisis') return pedirAnalisis(texto, quiereNuevo(texto), deps, inicio, hoy, t)
  if (q?.tema === 'ultimo_analisis') return como('UltimoAnalisisIntent')
  // "¿Y en Nu?", solo "Nequi", o "¿cuánto tengo ahorrado en Nu?": el saldo de esa cuenta.
  if (q && (!q.tema || (q.tema === 'metas' && !mencionadas(texto, await deps.metas()).length)) && mencionadas(texto, (await deps.catalogos()).cuentas).length)
    return contestar(await responder({ tema: 'saldo' }, texto, deps, t, pesos))
  const dicho = q?.tema && (await responder(q, texto, deps, t, pesos))
  if (dicho) return contestar(dicho)
  if (atributos.paso === 'permiso') return preguntarPermiso(t, atributos.meses)
  return respuesta(t.noEntendi, { seguir: true })
}

// Los pasos en los que se está hablando de una receta.
const EN_RECETA = ['preparar', 'terminar', 'duda', 'permiso_duda', 'esperando_duda']

// ---- PIN ----
// Lo que se puede hacer sin PIN: no dice cifras de dinero ni guarda nada.
const SIN_PIN = ['AMAZON.StopIntent', 'AMAZON.CancelIntent', 'AMAZON.NavigateHomeIntent', 'AMAZON.HelpIntent', 'AMAZON.NoIntent', 'AMAZON.FallbackIntent']
const textoDe = (intent) => intent.slots?.texto?.value ?? ''
function esLibre(intent, atributos) {
  // Cocinar y mercar no dicen cifras de dinero. El antojo es texto libre: aunque suene a otra pregunta, es la respuesta.
  const enCocina = PASOS_COCINA.includes(atributos.paso)
  if (['antojo', 'duda'].includes(atributos.paso) && intent.name === 'PreguntaIntent') return true
  if (EN_RECETA.includes(atributos.paso) && intent.name === 'PreguntaIntent' && esDuda(textoDe(intent), interpretar(textoDe(intent)))) return true
  if (enCocina && intent.name === 'AMAZON.YesIntent') return true
  if (atributos.paso && atributos.paso !== 'semana' && !enCocina) return false
  if (SIN_PIN.includes(intent.name) || (atributos.paso === 'semana' && intent.name === 'AMAZON.YesIntent')) return true
  return intent.name === 'PreguntaIntent' && ['horario', 'cocina', 'ayuda', 'cerrar', null, undefined].includes(interpretar(textoDe(intent))?.tema)
}

const pedirPin = (texto, pedido) => {
  const r = respuesta(texto, { seguir: true, atributos: { paso: 'pin', pedido } })
  r.response.directives = [{ type: 'Dialog.ElicitSlot', slotToElicit: 'pin', updatedIntent: { name: 'PinIntent', confirmationStatus: 'NONE', slots: { pin: { name: 'pin', confirmationStatus: 'NONE' } } } }]
  return r
}

// Alexa separa el verbo del resto de la frase: aquí se vuelve a unir y sigue como pregunta libre.
const VERBOS = { BorrarIntent: 'borra', CorregirIntent: 'corrige' }

// Lo de la cocina y los viajes llega en intenciones propias, porque Alexa no reconoce bien un plato, un producto o una ciudad sueltos. Aquí vuelve a ser una frase.
const FRASES_COCINA = {
  AntojoIntent: (x, paso) => (paso === 'antojo' ? x : `dame una receta de ${x}`),
  PrepararIntent: (x) => `cómo preparo ${x}`,
  DudaRecetaIntent: (x, paso) => (x ? (EN_RECETA.includes(paso) ? x : `duda de la receta ${x}`) : 'tengo una duda'),
  AjustarRecetaIntent: (x, paso) => (paso === 'duda' ? x : `cambia la receta ${x}`),
  SinIngredienteIntent: (x) => `no tengo ${x}`,
  ViajeIntent: (x, paso) => (PASOS_VIAJE.includes(paso) ? x : `quiero viajar ${x}`.trim()),
  AgregarCompraIntent: (x) => `agrega ${x} a la lista de compras`,
  'AMAZON.NextIntent': () => 'siguiente paso',
  'AMAZON.PreviousIntent': () => 'paso anterior',
  'AMAZON.RepeatIntent': () => 'repite el paso',
}

// Dónde buscar el nombre que se dijo, según la pregunta.
async function nombresDe(q, deps) {
  if (q.tema === 'deudas') return ['personas', await deps.terceros()]
  if (q.tema === 'metas') return ['metas', await deps.metas()]
  if (['saldo', 'cuentas'].includes(q.tema)) return ['cuentas', (await deps.catalogos()).cuentas]
  if (['totales', 'topes', 'cierre'].includes(q.tema)) return ['categorías', (await deps.catalogos()).categorias.filter((c) => c.tipo === (q.tipo ?? 'egreso'))]
  return null
}

// Lo que las reglas no entienden se le pregunta a la IA, antes de decidir si hace falta el PIN.
// Devuelve la misma intención, la pregunta ya identificada, o una respuesta si nombró algo que no existe.
async function aclarar(intent, libre, deps) {
  const texto = textoDe(intent)
  if (intent.name !== 'PreguntaIntent' || interpretar(texto)?.tema !== null) return { intent }
  // "¿Y en Nu?" o solo "Nequi": el saldo de esa cuenta.
  const cuentas = mencionadas(texto, (await deps.catalogos()).cuentas)
  if (cuentas.length) return { intent: libre(`cuánto tengo en ${cuentas.map((c) => c.nombre).join(' y ')}`) }
  const leido = sePuedeEnviar(texto) ? leerInterpretacion(await deps.interpretarIA(texto)) : null
  if (!leido) return { intent }
  const { pregunta, nombre } = leido
  const buscados = nombre && (await nombresDe(interpretar(pregunta), deps))
  // Sin esto, "¿cuánto me bajé en X?" contestaría el total como si fuera lo de X.
  if (buscados && !mencionadas(pregunta, buscados[1]).length) return { respuesta: respuesta(textos(await deps.tono()).sinNombre(nombre, buscados[0]), { seguir: true }) }
  const nueva = libre(pregunta)
  nueva.slots.entendido = { name: 'entendido', value: pregunta }
  return { intent: nueva }
}

// Pide el PIN una vez por conversación y después atiende lo que se había preguntado.
export async function atender(cuerpo, deps, inicio = deps.ahora()) {
  const { request, session } = cuerpo
  if (request.type !== 'IntentRequest') return conversar(cuerpo, deps, inicio)
  const { pinOk, ...atributos } = session?.attributes ?? {}
  const seguir = async (intent, attributes, verificado) => {
    const r = await conversar({ ...cuerpo, request: { ...request, intent }, session: { ...session, attributes } }, deps, inicio)
    return verificado && !r.response.shouldEndSession ? { ...r, sessionAttributes: { ...r.sessionAttributes, pinOk: true } } : r
  }
  // Fuera del paso del PIN, cuatro cifras sueltas son una respuesta cualquiera (por ejemplo, el monto de un gasto).
  const libre = (value) => ({ name: 'PreguntaIntent', slots: { texto: { name: 'texto', value } } })
  const { name, slots: dichos } = request.intent
  let intent = name === 'PinIntent' && atributos.paso !== 'pin' ? libre(dichos?.pin?.value)
    : FRASES_COCINA[name] ? libre(FRASES_COCINA[name](Object.values(dichos ?? {})[0]?.value ?? '', atributos.paso))
    : name === 'SaldoCuentaIntent' ? libre(dichos?.cuenta?.value ? `cuánto tengo en ${reconocido(dichos.cuenta) ?? dichos.cuenta.value}` : 'saldo por cuentas')
    // Al dictar una descripción, Alexa a veces oye un "corrige" que nadie dijo: se pregunta otra vez, no se guarda algo inventado.
    : VERBOS[name] && atributos.slot === 'descripcion' ? libre('')
    : VERBOS[name] ? libre(`${VERBOS[name]} ${dichos?.texto?.value ?? 'el último movimiento'}`) : request.intent
  if (!atributos.paso) {
    const r = await aclarar(intent, libre, deps)
    if (r.respuesta) return pinOk ? { ...r.respuesta, sessionAttributes: { pinOk } } : r.respuesta
    intent = r.intent
  }
  if (pinOk) return seguir(intent, atributos, true)

  if (atributos.paso === 'pin') {
    if (['AMAZON.StopIntent', 'AMAZON.CancelIntent', 'AMAZON.NavigateHomeIntent', 'AMAZON.NoIntent'].includes(intent.name)) return seguir(intent, {}, false)
    const t = textos(await deps.tono())
    const dicho = Object.values(intent.slots ?? {}).map((s) => s?.value).filter(Boolean).join(' ')
    const pin = pinDictado(dicho)
    if (!pin) return esLibre(intent, {}) && interpretar(dicho)?.tema ? seguir(intent, {}, false) : pedirPin(t.pinNoEntendido, atributos.pedido)
    const estado = await deps.verificarPin(pin)
    if (estado === 'ok') return seguir(atributos.pedido.intent, atributos.pedido.atributos, true)
    return estado === 'bloqueado' ? respuesta(t.pinBloqueado) : pedirPin(t.pinMal, atributos.pedido)
  }

  if (esLibre(intent, atributos)) return seguir(intent, atributos, false)
  const estado = await deps.estadoPin()
  if (estado === 'sin_pin') return seguir(intent, atributos, false)
  const t = textos(await deps.tono())
  if (estado === 'bloqueado') return respuesta(t.pinBloqueado)
  const slots = Object.fromEntries(Object.entries(intent.slots ?? {}).map(([k, { name, value, resolutions }]) => [k, { name, value, resolutions }]))
  return pedirPin(t.pedirPin, { intent: { name: intent.name, slots }, atributos })
}

async function conversar(cuerpo, deps, inicio) {
  const { request, session } = cuerpo
  const atributos = session?.attributes ?? {}
  const hoy = new Date(deps.ahora()).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })

  if (request.type === 'SessionEndedRequest') return { version: '1.0', response: {} }
  const tono = await deps.tono()
  const t = textos(tono)
  if (request.type === 'LaunchRequest') return respuesta(t.saludo, { seguir: true, repetir: t.queDesea })
  if (request.type !== 'IntentRequest') return respuesta('No puedo atender esa solicitud.')

  // En una conversación abierta se puede seguir preguntando; una pregunta suelta ("dile a Airi…") termina ahí.
  const contestar = (texto) =>
    session?.new === false ? respuesta(`${texto} ${t.algoMas}`, { seguir: true, repetir: t.algoMas }) : respuesta(texto)

  const cocinar = (que, q) => atenderCocina(que, q, atributos, { deps, inicio, limite: LIMITE_MS, pausa: PAUSA_MS, tono, respuesta, contestar })
  const viajar = (que, q) => atenderViaje(que, q, atributos, { deps, inicio, limite: LIMITE_MS, pausa: PAUSA_MS, tono, respuesta, contestar, pesos })
  if (PASOS_VIAJE.includes(atributos.paso)) {
    const que = { 'AMAZON.YesIntent': { si: true }, 'AMAZON.NoIntent': { no: true }, 'AMAZON.FallbackIntent': { texto: '' } }[request.intent.name]
    const r = que && (await viajar(que, null))
    if (r) return r
  }
  if (PASOS_COCINA.includes(atributos.paso) && !['PreguntaIntent', 'AMAZON.StopIntent', 'AMAZON.CancelIntent', 'AMAZON.NavigateHomeIntent', 'AMAZON.HelpIntent'].includes(request.intent.name)) {
    const que = { 'AMAZON.YesIntent': { si: true }, 'AMAZON.NoIntent': { no: true }, 'AMAZON.FallbackIntent': { texto: '' } }[request.intent.name]
    const r = que && (await cocinar(que, null))
    if (r) return r
  }

  switch (request.intent.name) {
    case 'PreguntaIntent': {
      // Si la interpretó la IA, dice qué entendió: así se nota cuando se equivoca.
      const entendido = request.intent.slots?.entendido?.value
      return atenderPregunta(cuerpo, atributos, deps, inicio, t, entendido ? (x) => contestar(`${t.entendi(entendido)} ${x}`) : contestar, cocinar, viajar)
    }
    case 'SaldoIntent':
      return contestar(await responder({ tema: 'saldo' }, '', deps, t, pesos))
    case 'CuentasIntent':
      return contestar(await responder({ tema: 'cuentas' }, '', deps, t, pesos))
    case 'GastoIntent':
      return prepararMovimiento('egreso', request.intent.slots, deps, t)
    case 'IngresoIntent':
      return prepararMovimiento('ingreso', request.intent.slots, deps, t)
    case 'AnalisisIntent':
    case 'AnalisisNuevoIntent': {
      const dicho = textoDe(request.intent)
      return pedirAnalisis(dicho, request.intent.name === 'AnalisisNuevoIntent' || quiereNuevo(dicho), deps, inicio, hoy, t)
    }
    case 'UltimoAnalisisIntent': {
      const enCurso = await deps.pendiente()
      if (enCurso) return esperarAnalisis(enCurso.id, inicio, deps, hoy, t)
      const a = await deps.ultimo()
      return a ? leerAnalisis(a, hoy) : respuesta(t.sinAnalisis, { seguir: true, repetir: t.algoMas })
    }
    case 'AMAZON.YesIntent': {
      if (atributos.paso === 'registrar') return registrar(atributos, deps, t, contestar)
      if (POR_CONFIRMAR.includes(atributos.paso)) return corregir(atributos, deps, t, contestar)
      if (atributos.paso === 'permiso') {
        // Un "sí" repetido no debe producir un segundo envío.
        const enCurso = await deps.pendiente()
        const { id } = enCurso ?? (await deps.iniciar(await deps.datosIA(atributos.meses ?? MESES), tono))
        return esperarAnalisis(id, inicio, deps, hoy, t)
      }
      if (atributos.paso === 'escuchar') return esperarAnalisis(atributos.id, inicio, deps, hoy, t)
      if (atributos.paso === 'semana') return preguntarSemana(t, atributos.dato)
      if (atributos.paso === 'deuda') return preguntarPersona(t, atributos.direccion, await conDeuda(atributos.direccion, deps))
      if (atributos.paso === 'dato') return seguirMovimiento(atributos, undefined, deps, t)
      if (atributos.paso === 'analisis') return pedirAnalisis('', false, deps, inicio, hoy, t)
      if (atributos.paso === 'periodo') return preguntarPeriodo(t)
      // Un "sí" suelto, o una pregunta que Alexa oyó como "sí": que no suene a que volvió a empezar.
      return respuesta(t.diga, { seguir: true })
    }
    case 'AMAZON.NoIntent':
      if (atributos.paso === 'dato' && atributos.slot === 'descripcion') return seguirMovimiento(atributos, 'ninguna', deps, t)
      if (atributos.paso === 'registrar') return respuesta(t.noRegistrado)
      if ([...POR_CONFIRMAR, 'valor'].includes(atributos.paso)) return respuesta(t.noCambiado)
      if (atributos.paso === 'permiso') return respuesta(t.noEnviado)
      if (atributos.paso === 'escuchar') return respuesta(t.despues)
      return respuesta(t.listo)
    case 'AMAZON.StopIntent':
    case 'AMAZON.CancelIntent':
    case 'AMAZON.NavigateHomeIntent':
      return respuesta(t.adios)
    case 'AMAZON.HelpIntent':
      return respuesta(t.ayuda, { seguir: true, repetir: t.queDesea })
    default:
      if (POR_CONFIRMAR.includes(atributos.paso)) return confirmarMovimiento(t, atributos)
      if (atributos.paso === 'valor') return corregirMonto(null, atributos, t)
      // Si no entendió la respuesta al permiso, vuelve a preguntar: nunca se asume un sí.
      if (atributos.paso === 'permiso') return preguntarPermiso(t, atributos.meses)
      if (atributos.paso === 'semana') return preguntarSemana(t, atributos.dato)
      if (atributos.paso === 'deuda') return preguntarPersona(t, atributos.direccion, await conDeuda(atributos.direccion, deps))
      if (atributos.paso === 'dato') return seguirMovimiento(atributos, undefined, deps, t)
      if (atributos.paso === 'analisis') return pedirAnalisis('', false, deps, inicio, hoy, t)
      if (atributos.paso === 'periodo') return preguntarPeriodo(t)
      return respuesta(t.noEntendi, { seguir: true })
  }
}
