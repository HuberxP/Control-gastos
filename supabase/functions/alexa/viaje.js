// "Quiero viajar el 31 a mi casa": pregunta lo que falte, busca los pasajes y dice si alcanza la plata.
// Sin red ni base de datos, para poder probarlo en Node (scripts/probar-viaje.mjs).
//
// Lo que usa de `deps`, además de lo de logica.js:
//   viajes(): los últimos viajes, del más nuevo al más viejo
//   crearViaje(viaje): guarda { origen, destino, alias, ida, regreso, transporte } y devuelve { id }
//   hayBusqueda(): false si no hay clave de DeepSeek; entonces no se pide permiso, se pregunta el precio
//   buscarPasajes(id, viaje): lanza la búsqueda en segundo plano; false si no hay clave de DeepSeek
//   guardarPrecio(id, precio, transporte): el precio que se usó para la cuenta
//
// A DeepSeek solo van la ruta, las fechas y el transporte. La cuenta de si alcanza se hace aquí, sin IA.
import { enumerar, fechaDicha, fechaVoz, leerTurnos, normalizar, numero, rangoHorario } from './preguntas.js'
import { pagoEstimado } from './nomina.js'

export const PASOS_VIAJE = ['viaje_destino', 'viaje_casa', 'viaje_origen', 'viaje_ida', 'viaje_regreso', 'viaje_permiso', 'viaje_buscando', 'viaje_precio']
export const VIGENCIA_MS = 120_000 // una búsqueda sin terminar después de esto se da por perdida
const PRECIO_MIN = 10_000, PRECIO_MAX = 20_000_000

const COMUN = {
  deDonde: '¿Desde qué ciudad?',
  cualCasa: '¿En qué ciudad queda su casa?',
  esperando: 'Todavía estoy buscando los pasajes; puede tardar hasta dos minutos. ¿Reviso otra vez?',
  sinPrecio: 'No encontré un precio confiable.',
  fechaMala: 'Esa fecha no me sirve.',
}
const TEXTOS = {
  formal: {
    ...COMUN,
    destino: '¿A qué ciudad quiere viajar?', ida: '¿Qué día sale?', regreso: '¿Qué día regresa? Si es solo ida, dígame solo ida.',
    permiso: '¿Busco los pasajes? A DeepSeek solo se envían la ruta y las fechas, no su saldo.',
    precio: 'Si ya averiguó cuánto cuesta el pasaje, dígame el total.', trabaja: 'Tenga en cuenta que trabaja',
    quedan: 'Le quedarían', tiene: 'Tiene', sinPlan: 'El plan de dinero todavía no está activo en la aplicación, así que no puedo decirle si alcanza.', entran: 'le llegarían', confirme: 'Confirme el precio antes de comprar.',
    si: 'Sí alcanza.', justo: 'Alcanza, pero queda justo.', no: 'No alcanza sin tocar lo que ya está apartado. Le conviene dejarlo para después y seguir ahorrando.', sin: 'No tiene viajes guardados.',
  },
  cercano: {
    ...COMUN, cualCasa: '¿En qué ciudad queda tu casa?',
    destino: '¿Para dónde vas?', ida: '¿Qué día sales?', regreso: '¿Qué día vuelves? Si es solo ida, dime solo ida.',
    permiso: '¿Busco los pasajes? A DeepSeek solo le mando la ruta y las fechas, no tu saldo.',
    precio: 'Si ya averiguaste cuánto cuesta el pasaje, dime el total.', trabaja: 'Ojo que trabajas',
    quedan: 'Te quedarían', tiene: 'Tienes', sinPlan: 'El plan de dinero todavía no está activo en la aplicación, así que no puedo decirte si alcanza.', entran: 'te llegarían', confirme: 'Confirma el precio antes de comprar.',
    si: 'Sí alcanza.', justo: 'Alcanza, pero quedas justo.', no: 'No alcanza sin tocar lo que ya está apartado. Mejor déjalo quieto y sigue ahorrando.', sin: 'No tienes viajes guardados.',
  },
}

const VIAJE = '(viajar|viaj[eo]|pasajes?|tiquetes?|vuelos?)'
// Null si no habla de viajar. Los gastos, metas y presupuestos de viajes siguen por su camino.
export function interpretarViaje(t) {
  if (!new RegExp(`\\b${VIAJE}\\b`).test(t) || /\b(gast\w*|pague|pagado|compre|costo|registr\w*|anot\w*|agreg\w*|borr\w*|elimin\w*|corrig\w*|cambi\w*|metas?|topes?|presupuestos?|ahorrad[oa]|deb[oe]\w*|turnos?|categorias?)\b/.test(t)) return null
  if (/\b(como va|mi ultimo|el ultimo|retom\w*|sigamos|seguir)\b/.test(t) || /^(y )?(el |mi )?viaje$/.test(t)) return { tema: 'viaje', accion: 'retomar' }
  if (new RegExp(`^${VIAJE}\\b|\\b(quier\\w*|quisiera|voy a|vamos a|pienso|pens\\w*|plane\\w*|puedo|podria|organi\\w*|busca\\w*|averigu\\w*|comprar|cuanto|cuesta\\w*|alcanza|necesito|toca|tengo que|me gustaria)\\b.*\\b${VIAJE}\\b`).test(t)) return { tema: 'viaje', accion: 'nuevo' }
  return null
}

const FIN = '(?=[,.]|\\s+(?:a|para|hacia|desde|el|del|en|con|por|y|que|mañana|hoy|pasado|este|regres\\S*|volv\\S*|vuelv\\S*|solo)(?:\\s|$)|$)'
const lugarTras = (texto, prep) => {
  const m = texto.match(new RegExp(`(?:^|\\s)(?:${prep})\\s+(?!(?:las?|los)\\s+(?:una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|\\d)|viajar|comprar|buscar|ver|que\\b|el\\s+(?:\\d|primero|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|pr[oó]ximo))((?:el\\s+|la\\s+)?.+?)${FIN}`, 'iu'))
  return m ? limpiarLugar(m[1]) : null
}
// Un nombre de ciudad razonable, o null. Llega de la voz y termina en el texto que lee DeepSeek.
export function limpiarLugar(texto) {
  const l = String(texto ?? '').replace(/^(?:(?:es|queda|vivo|viajo|voy|salgo|quiero ir|a|para|hacia|desde|de|en)\s+)+/i, '').replace(/[^\p{L}\p{N}\s.'-]/gu, ' ').replace(/\s+/g, ' ').trim().replace(/[.]$/, '')
  return l.length >= 3 && l.length <= 40 && l.split(' ').length <= 5 && !/^\d/.test(l) && !NO_ES_LUGAR.test(normalizar(l)) ? l[0].toUpperCase() + l.slice(1) : null
}
// "El fin de semana a Pereira" o "de paseo a Cali": lo que va antes de "a" no es la ciudad de salida.
const NO_ES_ORIGEN = /\b(semana|puente|festivos?|vacaciones|paseo|viaje|trabajo|visita|descanso|turno|ida|regreso|vuelta|afan|urgencia|manana|tarde|noche|madrugada)\b/
const NO_ES_LUGAR = /^((yo |aun |todavia )?no (lo )?(se|recuerdo)\b.*|ni idea|cualquier\w*( \w+)?|donde sea|repit\w*.*|otra vez)$/
const esCasa = (l) => /^(la |mi )?(casa|pueblo|tierra)( mia)?$/.test(normalizar(l)) || /\bmi (casa|pueblo|tierra)\b/.test(normalizar(l))
const MES = /^(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/
const soloIda = (t) => /\bsolo (de )?ida\b|\b(no (regreso|vuelvo|se)|sin regreso)\b/.test(t)

// Una fecha en medio de una frase. `base`: el día desde el que se cuentan "el domingo" o "el 3".
export function fechaEn(texto, base, hoy = base) {
  const t = normalizar(texto).replace(/\b(del|al)\b/g, 'el')
  if (/\bhoy\b/.test(t)) return hoy
  const suelto = t.match(/\b(?:el|dia) (\d{1,2}|primero)\b(?! de [a-z])/)
  const f = fechaDicha(suelto ? `el ${suelto[1]}` : t, base)
  if (f || f === false) return f
  const r = rangoHorario(t, /\bmanana\b/.test(t) ? hoy : base)
  return r && r.desde === r.hasta ? r.desde : null
}

// Todo lo que se dijo de una vez: "viajar de Medellín a Montería del 31 de diciembre al 3 de enero en bus".
export function leerViaje(texto, hoy) {
  const t = normalizar(texto)
  const v = {}
  const destino = lugarTras(texto, 'a|para|hacia')
  if (destino) v.destino = destino
  // "De Medellín a Cali", sin confundirlo con "el 31 de diciembre a Cali".
  const origen = lugarTras(texto, 'desde') ?? [...texto.matchAll(/(?:^|\s)de\s+(\S+(?:\s+\S+){0,3}?)\s+(?:a|para|hacia)\s/giu)].map((m) => limpiarLugar(m[1])).find((l) => l && !MES.test(normalizar(l)) && !NO_ES_ORIGEN.test(normalizar(l)))
  if (origen && fechaEn(origen, hoy) == null && !esCasa(origen)) v.origen = origen
  const [antes, despues] = [t.split(/\b(?:regres\w*|volv\w*|vuelv\w*)\b|\bal (?=\d|primero)/)].map((p) => [p[0], p.slice(1).join(' ')])[0]
  const ida = fechaEn(antes, hoy)
  if (ida) v.ida = ida
  if (soloIda(t)) v.regreso = null
  else if (despues) { const r = fechaEn(/^\s*(\d|primero)/.test(despues) ? `el ${despues}` : despues, ida || hoy, hoy); if (r && r >= (ida || hoy)) v.regreso = r }
  const bus = /\b(bus|buses|flota|terrestre)\b/.test(t), avion = /\b(avion|vuelos?|aereo|volando)\b/.test(t)
  if (bus !== avion) v.transporte = bus ? 'bus' : 'avion'
  return v
}

// Con las cifras de plan_dinero(): lo libre ya descuenta fijos, deudas, comida y ahorro hasta el próximo pago.
export function veredicto(precio, plan) {
  const libre = Number(plan.faltante) > 0 ? 0 : Number(plan.libre)
  return { libre, queda: libre - precio, caso: precio > libre ? 'no' : precio > libre / 2 ? 'justo' : 'si' }
}

const nombreTransporte = (x) => (x === 'bus' ? 'en bus' : 'en avión')
const preciosDe = (viaje) => (viaje.opciones ?? []).filter((o) => o.precio >= PRECIO_MIN && o.precio <= PRECIO_MAX).sort((a, b) => a.precio - b.precio)
const mayuscula = (s) => s[0].toUpperCase() + s.slice(1)

// `x` y `que` son iguales a los de atenderCocina(). Devuelve null si no le corresponde.
export async function atenderViaje(que, q, atributos, x) {
  const { deps, respuesta, contestar, pesos } = x
  const v = TEXTOS[x.tono] ?? TEXTOS.formal
  const paso = PASOS_VIAJE.includes(atributos.paso) ? atributos.paso : null
  if (!paso && q?.tema !== 'viaje') return null
  const hoy = deps.hoy()
  const texto = que.texto ?? ''
  const t = normalizar(texto)

  const preguntar = (dicho, siguiente, mas, repetir = dicho) => {
    const r = respuesta(dicho, { seguir: true, repetir, atributos: { paso: siguiente, ...mas } })
    // Una ciudad es texto libre: sin pedir ese dato expresamente, Alexa no lo entrega.
    if (!['viaje_permiso', 'viaje_buscando'].includes(siguiente))
      r.response.directives = [{ type: 'Dialog.ElicitSlot', slotToElicit: 'viaje', updatedIntent: { name: 'ViajeIntent', confirmationStatus: 'NONE', slots: { viaje: { name: 'viaje', confirmationStatus: 'NONE' } } } }]
    return r
  }

  // Pregunta lo primero que falte. Lo que se dijo antes viaja en los atributos de la conversación.
  const seguir = async (viaje, aviso = '') => {
    const pedir = (dicho, siguiente) => preguntar(`${aviso}${dicho}`, siguiente, { viaje }, dicho)
    if (!viaje.destino) return pedir(v.destino, 'viaje_destino')
    if (esCasa(viaje.destino) || !viaje.origen) {
      const previos = await deps.viajes()
      if (esCasa(viaje.destino)) {
        const casa = previos.find((p) => p.alias === 'casa')?.destino
        if (!casa) return pedir(v.cualCasa, 'viaje_casa')
        viaje = { ...viaje, destino: casa, alias: 'casa' }
      }
      const origen = viaje.origen ?? previos.find((p) => normalizar(p.origen) !== normalizar(viaje.destino))?.origen
      if (!origen) return pedir(v.deDonde, 'viaje_origen')
      viaje = { ...viaje, origen }
    }
    if (!viaje.ida) return pedir(v.ida, 'viaje_ida')
    if (viaje.regreso === undefined) return pedir(v.regreso, 'viaje_regreso')
    const fechas = `el ${fechaVoz(viaje.ida)}${viaje.regreso ? ` y vuelta el ${fechaVoz(viaje.regreso)}` : ', solo ida'}`
    const resumen = `De ${viaje.origen} a ${viaje.destino}, ${fechas}. ${await turnosDe(viaje)}`
    if (!deps.hayBusqueda()) return pedirPrecio((await deps.crearViaje(viaje)).id, viaje, resumen)
    return preguntar(`${resumen}${v.permiso}`, 'viaje_permiso', { viaje }, v.permiso)
  }

  const turnosDe = async ({ ida, regreso }) => {
    const dias = (await leerTurnos(deps, regreso ?? ida))(ida, regreso ?? ida).filter((d) => !d.libre)
    if (!dias.length) return ''
    const dichos = dias.slice(0, 3).map((d) => `el ${fechaVoz(d.fecha)}`)
    const mas = dias.length - dichos.length
    return `${v.trabaja} ${mas ? `${dichos.join(', ')} y ${mas} ${mas === 1 ? 'día' : 'días'} más` : enumerar(dichos)}${dias.some((d) => d.estimado) ? ', según el ciclo de turnos' : ''}. `
  }

  const pedirPrecio = (id, viaje, aviso = '') => preguntar(`${aviso}${v.precio}`, 'viaje_precio', { id, viaje }, v.precio)

  // Lo que cuesta, lo que quedaría y si conviene. `inicio` dice de dónde salió el precio.
  const responder = async (viaje, precio, inicio) => {
    const plan = await deps.plan()
    if (!plan) return contestar(`${inicio} ${v.sinPlan}`)
    const { libre, queda, caso } = veredicto(precio, plan)
    const hasta = `hasta el pago del ${fechaVoz(plan.proximo_pago)}`
    const cuenta = caso === 'no' ? `${v.tiene} ${pesos(libre)} libres ${hasta}, ${libre > 0 ? 'así que ' : ''}faltarían ${pesos(precio - libre)}.` : `${v.quedan} ${pesos(queda)} libres ${hasta}.`
    // Un pago que llega antes de salir o que podría cubrir lo que falta: se informa, pero no se da por hecho.
    const pago = caso !== 'si' ? await pagoEstimado(deps).catch(() => null) : null
    const llega = pago?.neto ? ` Para el pago del ${fechaVoz(pago.fecha)} ${v.entran} unos ${pesos(pago.neto)}, que no conté.` : ''
    return contestar(`${inicio} ${v[caso]} ${cuenta} Eso es solo el pasaje.${llega}`)
  }

  const contarPrecios = async (viaje) => {
    const opciones = preciosDe(viaje)
    if (!opciones.length) return pedirPrecio(viaje.id, viaje, `${v.sinPrecio} `)
    const [barata, otra] = opciones
    await deps.guardarPrecio(viaje.id, barata.precio, barata.transporte)
    const trayecto = viaje.regreso ? 'ida y vuelta' : 'solo ida'
    const dice = (o) => `${nombreTransporte(o.transporte)} unos ${pesos(o.precio)}${o.empresa ? ` con ${o.empresa}` : ''}`
    return responder(viaje, barata.precio, `${mayuscula(trayecto)} a ${viaje.destino} cuesta ${dice(barata)}${otra ? `, o ${dice(otra)}` : ''}. ${v.confirme}`)
  }

  const esperar = async ({ id, viaje, desde }) => {
    for (;;) {
      const guardado = (await deps.viajes()).find((p) => p.id === id)
      if (guardado?.estado === 'listo') return contarPrecios(guardado)
      if (!guardado || guardado.estado === 'error' || deps.ahora() - desde > VIGENCIA_MS) return pedirPrecio(id, viaje, `${v.sinPrecio} `)
      if (deps.ahora() - x.inicio + x.pausa >= x.limite) return preguntar(v.esperando, 'viaje_buscando', { id, viaje, desde })
      await deps.esperar(x.pausa)
    }
  }

  if (que.no) {
    if (paso !== 'viaje_permiso') return null // un "no" cierra, como en el resto
    const { id } = await deps.crearViaje(atributos.viaje)
    return pedirPrecio(id, atributos.viaje)
  }
  if (que.si) {
    if (paso === 'viaje_buscando') return esperar(atributos)
    if (paso === 'viaje_precio') return pedirPrecio(atributos.id, atributos.viaje)
    if (paso !== 'viaje_permiso') return seguir(atributos.viaje ?? {})
    const { id } = await deps.crearViaje(atributos.viaje)
    if (!(await deps.buscarPasajes(id, atributos.viaje))) return pedirPrecio(id, atributos.viaje, 'La búsqueda de pasajes no está activa. ')
    return esperar({ id, viaje: atributos.viaje, desde: deps.ahora() })
  }

  if (q?.tema === 'viaje') {
    if (q.accion !== 'retomar') return seguir(leerViaje(texto, hoy))
    const ultimo = (await deps.viajes())[0]
    if (!ultimo) return seguir({}, `${v.sin} `)
    if (ultimo.estado === 'pendiente' && deps.ahora() - Date.parse(ultimo.creado) < VIGENCIA_MS) return esperar({ id: ultimo.id, viaje: ultimo, desde: Date.parse(ultimo.creado) })
    if (ultimo.ida < hoy) return seguir({}, `${v.sin} `)
    return ultimo.precio ? responder(ultimo, Number(ultimo.precio), `El viaje a ${ultimo.destino} del ${fechaVoz(ultimo.ida)}, por ${pesos(ultimo.precio)}.`) : pedirPrecio(ultimo.id, ultimo)
  }

  const viaje = atributos.viaje ?? {}
  // Preguntó otra cosa a mitad del viaje. Las fechas también suenan a horario, así que se miran antes.
  const fecha = ['viaje_ida', 'viaje_regreso'].includes(paso) ? fechaEn(texto, paso === 'viaje_regreso' ? viaje.ida : hoy, hoy) : null
  if (fecha == null && q?.tema && !(paso === 'viaje_precio' && numero(texto) != null)) return null

  if (paso === 'viaje_destino') return seguir({ ...viaje, ...leerViaje(texto, hoy), destino: lugarTras(texto, 'a|para|hacia') ?? limpiarLugar(texto) })
  if (paso === 'viaje_casa') return esCasa(texto) ? seguir(viaje) : seguir({ ...viaje, destino: limpiarLugar(texto), alias: 'casa' })
  if (paso === 'viaje_origen') return seguir({ ...viaje, origen: limpiarLugar(texto) ?? undefined })
  if (paso === 'viaje_ida') return fecha && fecha >= hoy ? seguir({ ...viaje, ida: fecha }) : seguir(viaje, t ? `${v.fechaMala} ` : '')
  if (paso === 'viaje_regreso') {
    if (soloIda(t)) return seguir({ ...viaje, regreso: null })
    return fecha && fecha >= viaje.ida ? seguir({ ...viaje, regreso: fecha }) : seguir(viaje, t ? `${v.fechaMala} ` : '')
  }
  if (paso === 'viaje_precio') {
    const precio = numero(texto)
    if (!(precio >= PRECIO_MIN && precio <= PRECIO_MAX)) return pedirPrecio(atributos.id, viaje)
    await deps.guardarPrecio(atributos.id, precio, viaje.transporte ?? null)
    return responder(viaje, precio, `A ${viaje.destino} por ${pesos(precio)}.`)
  }
  return paso === 'viaje_buscando' ? preguntar(v.esperando, paso, { id: atributos.id, viaje, desde: atributos.desde }) : seguir(viaje)
}
