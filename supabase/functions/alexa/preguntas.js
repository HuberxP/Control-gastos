// Entiende preguntas libres sobre las finanzas ("¿quién me debe?", "¿en qué se me va la plata?").
// Todo ocurre aquí con palabras clave, al instante y sin IA. Lo que no se entienda aquí pasa a ia.js.
// Sin red ni base de datos, para poder probarlo en Node (scripts/probar-alexa.mjs).

import { HISTORIA, predecir } from '../../../src/lib/ciclo.js'
import { interpretarCocina } from './cocina.js'
import { horasVoz, responderNomina } from './nomina.js'
import { interpretarViaje } from './viaje.js'

export const normalizar = (s) =>
  String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/(\d)[.,](?=\d{3}\b)/g, '$1').replace(/[^a-z0-9]+/g, ' ').trim()
    // Alexa a veces parte o cambia "en Nequi".
    .replace(/\ben (ne qui|ne ki|ne que|neque|mequi|aqui|el que)$/, 'en nequi')

// Palabras sin tildes ni plural simple: "Comidas" y "comida" son la misma.
// Los nombres de las cuentas a veces llegan como Alexa los oye: "new" o "neki".
const OIDO = { new: 'nu', niu: 'nu', nou: 'nu', nubank: 'nu', newbank: 'nu', neki: 'nequi', nequy: 'nequi', neky: 'nequi', nekki: 'nequi', enequi: 'nequi' }
export const palabras = (s) => normalizar(s).split(' ').filter(Boolean).map((p) => OIDO[p] ?? (p.length > 3 ? p.replace(/s$/, '') : p))

// ---- Montos dictados: "veinte mil", "20 mil", "20.000", "un millón y medio", "20 lucas" ----
const NUM = {
  cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13,
  catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintidos: 22, veintitres: 23,
  veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60,
  setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600,
  setecientos: 700, ochocientos: 800, novecientos: 900,
}
const MILES = ['mil', 'luca', 'lucas', 'barra', 'barras']
const MILLONES = ['millon', 'millones', 'palo', 'palos']

export function numero(texto) {
  const ps = normalizar(texto).split(' ')
  let mejor = null
  for (let i = 0; i < ps.length; ) {
    let total = 0, grupo = 0, ultima = 1, j = i, hay = false
    for (; j < ps.length; j++) {
      const p = ps[j]
      if (/^\d+$/.test(p) || p in NUM) { grupo += /^\d+$/.test(p) ? Number(p) : NUM[p]; hay = true }
      else if (MILES.includes(p)) { total += (grupo || 1) * 1e3; grupo = 0; ultima = 1e3; hay = true }
      else if (MILLONES.includes(p)) { total = (total + (grupo || (ps[j - 1] === 'medio' ? 0.5 : 1))) * 1e6; grupo = 0; ultima = 1e6; hay = true }
      else if (p === 'medio' && ps[j - 1] === 'y' && ultima > 1) total += ultima / 2
      else if (p === 'medio' && MILLONES.includes(ps[j + 1])) hay = true
      else if (!(p === 'y' && hay)) break
    }
    // "un gasto": ahí "un" es artículo, no una cantidad.
    if (hay && !(j - i === 1 && ['un', 'una', 'uno'].includes(ps[i]))) mejor = Math.max(mejor ?? 0, total + grupo)
    i = Math.max(j, i + 1)
  }
  return mejor
}

// Un PIN dictado: "uno dos tres cuatro", "1 2 3 4", "doce treinta y cuatro", "mil doscientos treinta y cuatro".
// null si no son exactamente 4 dígitos.
export function pinDictado(texto) {
  const ps = normalizar(texto).split(' ').filter((p) => /^\d+$/.test(p) || p in NUM || p === 'y' || MILES.includes(p))
  let digitos = ''
  for (let i = 0; i < ps.length; i++) {
    const n = /^\d+$/.test(ps[i]) ? ps[i] : ps[i] in NUM ? String(NUM[ps[i]]) : ''
    if (ps[i + 1] === 'y' && NUM[ps[i]] >= 30 && NUM[ps[i + 2]] < 10) { digitos += NUM[ps[i]] + NUM[ps[i + 2]]; i += 2 } else digitos += n
  }
  if (!ps.some((p) => MILES.includes(p)) && /^\d{4}$/.test(digitos)) return digitos
  const n = numero(texto)
  return n >= 1000 && n <= 9999 ? String(n) : null
}

// ---- Periodos ----
const MESES_NOMBRE = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const iso = (d) => d.toISOString().slice(0, 10)

export function periodo(texto, hoy) {
  const t = normalizar(texto)
  const [a, m, d] = hoy.split('-').map(Number)
  const dia = (n) => iso(new Date(Date.UTC(a, m - 1, d + n)))
  const mes = (anio, i) => ({ desde: iso(new Date(Date.UTC(anio, i, 1))), hasta: iso(new Date(Date.UTC(anio, i + 1, 0))) })
  const lunes = -((new Date(`${hoy}T00:00:00Z`).getUTCDay() + 6) % 7)
  if (/\bhoy\b/.test(t)) return { desde: hoy, hasta: hoy, nombre: 'hoy' }
  if (/\bayer\b/.test(t)) return { desde: dia(-1), hasta: dia(-1), nombre: 'ayer' }
  if (/semana (pasada|anterior)/.test(t)) return { desde: dia(lunes - 7), hasta: dia(lunes - 1), nombre: 'la semana pasada' }
  if (/semana/.test(t)) return { desde: dia(lunes), hasta: hoy, nombre: 'esta semana' }
  if (/mes (pasado|anterior)/.test(t)) return { ...mes(a, m - 2), nombre: 'el mes pasado' }
  const i = MESES_NOMBRE.findIndex((n) => new RegExp(`\\b${n}\\b`).test(t))
  if (i >= 0) return { ...mes(i > m - 1 ? a - 1 : a, i), nombre: `en ${MESES_NOMBRE[i]}` }
  if (/\bano (pasado|anterior)/.test(t)) return { desde: `${a - 1}-01-01`, hasta: `${a - 1}-12-31`, nombre: 'el año pasado' }
  if (/\bano\b/.test(t)) return { desde: `${a}-01-01`, hasta: hoy, nombre: 'este año' }
  return { ...mes(a, m - 1), nombre: 'este mes' }
}

// ---- Qué está preguntando ----
// El orden importa: lo más específico va primero.
export function interpretar(texto) {
  const t = normalizar(texto)
  if (!t) return null
  const es = (r) => r.test(t)
  // Mientras se pide un dato libre (una ciudad, un antojo), Alexa entrega "cancela" como texto y no como intención.
  if (es(/^(cancel\w*( (el|mi|este|ese) viaje| eso| todo)?|detente|olvidal[oa]|olvidate|dejal[oa]( asi| quieto)?|salir|salte|basta|para ya)$/)) return { tema: 'cerrar' }
  if (es(/^((no|ya|gracias|muchas|bueno|nada|mas|eso|es|todo|seria|listo) ?)+$/) && es(/^no$|\b(ya|gracias|nada|eso|listo)\b|^no mas$/)) return { tema: 'cerrar' }
  if (es(/^(es que )?(ya )?(no (me )?(recuerdo|acuerdo)|se me olvido)( (de )?(que|como|nada)\b.*)?$|^ayuda(me)?$|\bque (mas )?(puedes hacer|puede hacer|sabes hacer|sabe hacer|(te |le )?puedo (preguntar|pedir)\w*)\b/)) return { tema: 'ayuda' }
  const pregunta = es(/\b(cuanto|cuanta|cuantos|cuantas|que|cual|cuales|quien|quienes|como|dime|cuentame|muestrame)\b/)

  const cocina = interpretarCocina(t)
  if (cocina) return cocina
  const viaje = interpretarViaje(t)
  if (viaje) return viaje

  // Corregir algo ya guardado. Solo gastos e ingresos: nunca deudas, metas, turnos ni transferencias.
  const borrar = es(/\b(borr|elimin|anul|deshac|deshaz|quita)\w*/)
  if ((borrar || es(/\b(corrig|corrij|cambi|modific|edit|me equivoque)\w*/)) && !es(/\b(deudas?|abonos?|prestamos?|metas?|analisis|turnos?|horarios?|transferencias?|pin|cuentas?)\b/)) {
    if (es(/\b(todos|todas|todo)\b|\bultim[oa]s\b/)) return { tema: 'corregir', accion: 'varios' }
    if (es(/\b(gasto|ingreso|movimiento|registro|compra|ultimo|ultima|monto|valor|eso)\b/) || es(/^\w+(lo|la)\b/) || es(/^me equivoque\b/))
      return { tema: 'corregir', accion: borrar ? 'borrar' : 'monto', tipo: es(/\b(gasto|compra)\b/) ? 'egreso' : es(/\bingreso\b/) ? 'ingreso' : null }
  }

  // "¿Cómo me fue en la quincena?": lo ya registrado. Lo que falta por pagar va en nómina, más abajo.
  if (es(/\bquincena\b/) && !es(/\b(horas?|extras|puedo|van a|va a|voy a|llega|llegan|estimad\w*|proxim[oa]|siguiente|pagaron|horario|trabaj\w*|descans\w*)\b/) &&
    es(/\b(cierr\w*|cerr\w*|resumen|balance|compar\w*|como (me )?(fue|voy|va|vamos|termin\w*)|gast\w*|ahorr\w*|gane|ganado|pasada|anterior|antepasada|ultima)\b/))
    return { tema: 'cierre', atras: es(/\bantepasada\b/) ? 2 : es(/\b(pasada|anterior|ultima)\b/) && !es(/\bcompar/) ? 1 : es(/\b(esta|actual|voy|va|vamos|llevo|he|en curso)\b/) ? 0 : null }

  const orden = es(/\b(registr|anot|agreg|anad|apunt|ingresa\b|mete\b|guarda\b)\w*/) && es(/\b(gast|ingres|pag|compr|entrada)/)
  const hecho = !pregunta && numero(t) != null && es(/\b(gaste|pague|compre|me gaste|recibi|me pagaron|me entraron|me entro|me llegaron|me consignaron|gane)\b/)
  if (orden || hecho) return { tema: 'registrar', tipo: es(/\b(gasto|gaste|pague|pago|compr\w*)\b/) ? 'egreso' : 'ingreso' }

  // Pago de la empresa y horas extra. Lo que ya pasó ("cuánto me pagaron") sale de los movimientos, no de aquí.
  if (!es(/\bhorario\b/) && !es(/\b(pasad[oa]|pagaron|llego|recibi|gaste|gastos?|pendientes?|fij[oa]s?)\b/)) {
    if (es(/\bhoras? extras?\b|\bextras\b/)) return { tema: 'nomina', dato: 'extras' }
    if (es(/\bhoras\b.*\b(trabaj|hech|he (echo|hecho)|llevo)|\b(trabaj\w*|llevo)\b.*\bhoras\b/)) return { tema: 'nomina', dato: 'horas' }
    if (es(/\b(proxim[oa]|siguiente|estimad[oa]|aproximad[oa])\b.*\b(pago|quincena|sueldo|salario|nomina|colilla)\b/) || es(/\b(pago|valor|sueldo) (\w+ )*(la |mi )?quincena\b/) || es(/\bcolilla\b/) ||
      es(/\b(me (van|va) a (pagar|llegar|consignar|entrar)|me pagan|me pagaran|me llega(ra|ria)?|voy a (recibir|ganar|cobrar))\b/) || es(/^(y )?(cuanto (es|sera|seria) )?(de )?(la |mi )quincena$/))
      return { tema: 'nomina', dato: 'pago' }
  }

  if ((es(/\b(horarios?|turnos?|trabajo|trabajar|trabaje|laboro|descansos?|descansar|descanse|jornada)\b/) || es(/\bque (me )?toca (el|hoy|manana|pasado)\b/) || es(/\b(a que hora|que horas?|cuando|que dias?)\b.*\b(entro|entrar|salgo|salir|me toca|voy)\b/)) && !es(/\b(gast|gan[eo]|pag|cobr|ingres|deb)/))
    return { tema: 'horario', dato: es(/\b(entro|entrar)\b/) ? 'entrada' : es(/\b(salgo|salir)\b/) ? 'salida' : es(/\b(descans\w*|libro)\b/) ? (es(/\b(cuando|proximo|siguiente|cuanto)\b/) ? 'proximo_descanso' : 'descanso') : es(/\bque dias?\b|\bcuantos dias\b|\bresumen\b/) ? 'dias' : null }

  // Plan de ahorro de la app ("¿cuánto paso a Nu?"). Va antes de deudas: "cuánto debería ahorrar" no es una deuda.
  if ((es(/\bahorr/) && es(/\b(puedo|deberia|debo|muevo|mover|paso|pasar|meto|guardo|conviene|\w*consej\w*|recom\w*|recomiend\w*)\b/)) || es(/\bcuant[oa]\b.*\b(muevo|mover|paso|pasar|meto|meter|guardo|guardar)\b.*\b(nu|nubank|bank)\b/))
    return { tema: 'ahorro' }

  if (es(/\b(ultimo|anterior|repite)\b.*\banalisis\b/)) return { tema: 'ultimo_analisis' }
  if (es(/\b(analisis|analiz\w*|consejos?|aconsej\w*|recomend\w*|recomiend\w*|deepseek|diagnostico)\b/)) return { tema: 'analisis' }

  const deuda = es(/\b(deb\w*|deud\w*|prest\w*|cobr\w*|fi(e|a)(do|ron)|acreedores)\b/) || es(/^(lo |que hay |que tengo )?por pagar$/)
  if (!deuda && es(/\b(gastos?|pagos?|ingresos?|cuentas?) fij|recurrente|\b(recibos|facturas)\b|\b(falta\w*|toca|tengo que|pendientes?)\b.*\bpag|\bpagos? pendiente/)) return { tema: 'fijos' }
  if (deuda) {
    const cobrar = es(/\bme (deb|adeud|qued\w+ deb|estan? deb|tienen que pagar)|\b(cobr\w*|deudor(es)?)\b|\b(preste|he prestado|le presto|les presto|tengo prestad\w+)\b/)
    const pagar = es(/\b(debo|debemos|adeudo|acreedores)\b|\b(estoy|quedo|ando) debiendo|\bpor pagar\b|\bme (presto|prestaron|han prestado|ha prestado|cobran|cobra)\b/)
    return { tema: 'deudas', direccion: pagar && !cobrar ? 'debo' : cobrar && !pagar ? 'me_deben' : es(/\bme (cobran|cobra)\b/) ? 'debo' : null, vencidas: es(/\b(vencid|atrasad)/) }
  }
  if (es(/\b(meta|metas|ahorr\w*|alcancia)\b/)) return { tema: 'metas' }
  if (es(/\b(topes?|presupuestos?|limites?|me pase|pasado|excedi\w*)\b/) && !es(/\b(mes|semana|ano) pasad/)) return { tema: 'topes' }
  if (!es(/\bpuedo gastar\b/) && es(/\bcuantos dias|\bme (alcanza|dura|rinde)|\b(diario|al dia|por dia|promedio)\b/)) return { tema: 'ritmo' }
  if (es(/\b(disponible|libre|puedo gastar|me queda|me quedan|me sobra)\b/)) return { tema: 'disponible' }
  if (es(/\bultim\w+ (\w+ )?(movimiento|gasto|ingreso|compra|pago|transaccion)|\bmovimientos\b|\bultimo que (gaste|pague|compre)/))
    return { tema: 'ultimos', tipo: es(/\b(gasto|gastos|compra|compras|gaste|pague|compre)\b/) ? 'egreso' : es(/\bingresos?\b/) ? 'ingreso' : null }

  const ingreso = es(/\b(ingres\w*|entr(o|a|aron|ado|adas?|an)|recib\w*|gan(e|o|ado|ancias?)|pagaron|nomina|sueldo|salario|consignaron)\b/)
  const egreso = es(/\b(gast\w*|egres\w*|compr\w*|pag(ue|o|ado|ando)|sali(o|do|eron)|salidas|se (me )?(va|fue|ha ido|esta yendo))\b/)
  if ((ingreso && egreso) || es(/\b(balance|flujo)\b/)) return { tema: 'balance' }
  if (ingreso) return { tema: 'totales', tipo: 'ingreso' }
  if (egreso) return { tema: 'totales', tipo: 'egreso', detalle: es(/\b(en que|categorias?|mas|donde|que mas)\b/) }

  if (es(/\b(resumen|todo|finanzas|panorama|reporte|informe|como (voy|vamos|estoy|ando|van|esta la cosa))\b/)) return { tema: 'resumen' }
  // "Dame el saldo discriminado", "¿dónde tengo la plata?" o solo "discrimínalo": cada cuenta con su saldo.
  const separado = es(/\b(discrimin|desglos|detall|separ|repart|distribu)\w*/)
  if (es(/\b(cada|mis|las|todas|por) (cuentas?|bancos?)\b|\bcuentas\b|\bcada una\b|\bdonde (tengo|esta|hay)\b.*\b(plata|dinero|saldo)\b/) || (separado && es(/\b(saldo|plata|dinero)\b|^(y )?\w+$/))) return { tema: 'cuentas' }
  if (es(/\b(saldo|plata|platica|dinero|billete|fondos|efectivo|cuenta|tengo|hay)\b/)) return { tema: 'saldo' }
  // "¿Y la próxima semana?", después de oír el horario.
  if (es(/^(y )?(de |en |para )?(la )?((proxima|otra|siguiente) semana|semana (que viene|entrante|siguiente))$/)) return { tema: 'horario', dato: null }
  if (new RegExp(`^(y )?(para )?(el )?(dia )?((${DIAS_NOMBRE.join('|')}) )?(treinta y )?\\w+ de (${MESES_NOMBRE.join('|')})$`).test(t)) return { tema: 'horario', dato: null }
  return { tema: null }
}

// Palabras cotidianas para nombres de categoría.
const SINONIMOS = { comer: 'comida', arriendo: 'alquiler', renta: 'alquiler', almuerzo: 'comida', restaurante: 'comida', domicilio: 'comida', papa: 'padre', videojuego: 'juego', sueldo: 'nomina', salario: 'nomina' }

// Opciones cuyo nombre se menciona en la frase (basta una palabra del nombre si no es ambigua).
export function mencionadas(texto, opciones) {
  const dichas = palabras(texto).flatMap((p) => (SINONIMOS[p] ? [p, SINONIMOS[p]] : [p]))
  const con = opciones.map((o) => ({ o, p: palabras(o.nombre) }))
  const completas = con.filter(({ p }) => p.length && p.every((x) => dichas.includes(x)))
  if (completas.length) return completas.map(({ o }) => o)
  return con.filter(({ p }) => p.some((x) => x.length > 2 && !GENERICAS.has(x) && dichas.includes(x))).map(({ o }) => o)
}
const GENERICAS = new Set(['del', 'las', 'los', 'para', 'con', 'por', 'cuenta', 'gasto', 'ingreso', 'propio', 'banco', 'dinero', 'plata', 'mes', 'debe', 'debo'])

const lista = (partes, max = 6) => (partes.length > max ? [...partes.slice(0, max), `y ${partes.length - max} más`] : partes).join('. ')
const suma = (xs, f) => xs.reduce((s, x) => s + Number(f(x)), 0)
export const fechaVoz = (f) => { const [, m, d] = f.split('-').map(Number); return `${d} de ${MESES_NOMBRE[m - 1]}` }

// "en Juegos, desde Nequi", "con Ana, a Nu" (deudas) o "de Nequi a Nu" (transferencias).
const detalleMov = (m) => m.tipo === 'transferencia'
  ? ` de ${m.cuenta} a ${m.cuenta_destino}`
  : `${m.categoria ? ` en ${m.categoria}` : ''}${m.tercero ? ` con ${m.tercero}` : ''}${m.cuenta ? `, ${m.tipo === 'egreso' ? 'desde' : 'a'} ${m.cuenta}` : ''}`

// "cuánto tengo en X", "saldo de X", salvo "en total", "en este momento" y parecidos.
const CUENTA_NOMBRADA = /\b(tengo|hay|queda|saldo|plata|dinero)( \w+)? (en|de) (?!(total|general|todo|todas|todos|este|esta|estos|mi|mis|la|las|el|los|plata|dinero|cuentas?|bancos?|hoy|ahora|conjunto|fondos|saldo)\b)\w+/

// ---- Análisis ----
// "Los últimos seis meses", "del último mes", "tres". null si no dijo un periodo.
export function mesesDichos(texto) {
  const t = normalizar(texto)
  if (/\b(seis|6|semestre)\b/.test(t)) return 6
  if (/\b(tres|3|trimestre)\b/.test(t)) return 3
  return /\b(mes|treinta dias|30 dias)\b/.test(t) ? 1 : null
}
export const quiereNuevo = (texto) => /\b(nuev[oa]|otr[oa]|actualiz\w*)\b/.test(normalizar(texto))
export const quiereGuardado = (texto) => /\b(ultim[oa]|anterior|guardad[oa]|viej[oa]|mism[oa]|es[ea]|hecho|hiciste|hizo|repite\w*)\b/.test(normalizar(texto))

// La descripción de un gasto dictado: '' si no quiere ponerle.
export function descripcionDicha(texto) {
  const d = String(texto ?? '').trim().replace(/^(con |la )?descripci[oó]n (es |de |que diga )?|^(ponle|p[oó]ngale|que diga) (que diga )?/i, '').trim()
  if (/^((no|nada|ninguna?|sin|descripcion|asi|dejal[oa]|gracias|vaci[oa]|esta bien|le pongas|le ponga|quiero) ?)+$/.test(normalizar(d))) return ''
  return d ? (d[0].toUpperCase() + d.slice(1)).slice(0, 200) : ''
}

// ---- Horario ----
const DIAS_NOMBRE = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo']
const DIAS_VOZ = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
const mover = (f, n) => iso(new Date(Date.parse(`${f}T12:00:00Z`) + n * 864e5))
const diaSemana = (f) => (new Date(`${f}T12:00:00Z`).getUTCDay() + 6) % 7 // 0 = lunes

// "el 5 de enero", "el cinco de enero de 2027" o "el 5": la fecha más cercana a hoy (sin mes, la que viene).
// null si no dijo una fecha; `false` si esa fecha no existe.
const numeroDia = (p) => (/^\d+$/.test(p) ? Number(p) : /^(primero|uno)$/.test(p) ? 1 : p.split(' ').every((x) => x === 'y' || x in NUM) ? numero(p) : null)
export function fechaDicha(texto, hoy) {
  const t = normalizar(texto)
  const [anio, mes] = hoy.split('-').map(Number)
  const crear = (a, m, d) => { const f = new Date(Date.UTC(a, m, d)); return f.getUTCDate() === d ? iso(f) : null }
  const c = t.match(new RegExp(`\\b((?:treinta y )?\\w+) (?:de|del) (${MESES_NOMBRE.join('|')})(?: (?:de|del) (\\d{4}))?\\b`))
  const d = c && numeroDia(c[1])
  if (d != null) {
    const m = MESES_NOMBRE.indexOf(c[2])
    const cerca = (f) => Math.abs(Date.parse(f) - Date.parse(hoy))
    return (c[3] ? [Number(c[3])] : [anio, anio + 1, anio - 1]).map((a) => crear(a, m, d)).filter(Boolean).sort((x, y) => cerca(x) - cerca(y))[0] ?? false
  }
  const solo = t.match(/\b(?:el|dia) (treinta y uno|\w+)$/)
  const n = solo && numeroDia(solo[1])
  if (n == null) return null
  return [0, 1, 2].map((i) => crear(anio, mes - 1 + i, n)).find((f) => f && f >= hoy) ?? false
}

// null = no dijo cuándo.
export function rangoHorario(texto, hoy) {
  const t = normalizar(texto)
  const uno = (f, nombre) => ({ desde: f, hasta: f, nombre })
  const semana = (n, nombre) => { const l = mover(hoy, 7 * n - diaSemana(hoy)); return { desde: l, hasta: mover(l, 6), nombre } }
  const fecha = fechaDicha(t, hoy)
  if (fecha) return { ...uno(fecha, `el ${nombreDia(fecha)} ${fechaVoz(fecha)}`), fecha }
  if (/pasado manana/.test(t)) return uno(mover(hoy, 2), 'pasado mañana')
  if (/\bmanana\b/.test(t)) return uno(mover(hoy, 1), 'mañana')
  if (/\bhoy\b/.test(t)) return uno(hoy, 'hoy')
  if (/(proxima|siguiente|otra) semana|semana (que viene|entrante|siguiente|proxima)/.test(t)) return semana(1, 'la próxima semana')
  if (/semana (pasada|anterior)/.test(t)) return semana(-1, 'la semana pasada')
  const i = DIAS_NOMBRE.findIndex((d) => new RegExp(`\\b${d}\\b`).test(t))
  if (i >= 0) return uno(mover(hoy, (i - diaSemana(hoy) + 7) % 7), `el ${DIAS_VOZ[i]}`)
  return /semana|horario/.test(t) ? semana(0, 'esta semana') : null
}

// "¿Cuál es mi horario?" sin decir cuándo: hay que preguntar la semana.
export const faltaSemana = (q, texto, hoy) => {
  const t = normalizar(texto)
  if (!q.dato && /\bhoy y (\w+ )?manana\b/.test(t)) return true
  return !/\bsemana\b/.test(t) && !rangoHorario(t.replace(/\bhorarios?\b/g, ''), hoy) && (['dias', 'descanso'].includes(q.dato) || (!q.dato && /\bhorarios?\b/.test(t)))
}

// La respuesta a esa pregunta: "la próxima", "de la pasada", "esta" o un día ("mañana").
export function semanaDicha(texto, hoy) {
  const t = normalizar(texto)
  if (/\b(pasada|anterior|paso)\b/.test(t)) return 'semana pasada'
  if (/\b(proxima|siguiente|otra|viene|entrante)\b/.test(t)) return 'próxima semana'
  return /\b(esta|actual|presente)\b/.test(t) ? 'esta semana' : rangoHorario(t, hoy) && t
}

export function horaVoz(h) {
  const [a, m] = h.split(':').map(Number)
  const parte = a < 6 ? 'de la madrugada' : a < 12 ? 'de la mañana' : a === 12 ? 'del mediodía' : a < 19 ? 'de la tarde' : 'de la noche'
  return `${((a + 11) % 12) + 1}${m ? ` y ${m}` : ''} ${parte}`
}
const conArticulo = (h) => `${/^1( |$)/.test(horaVoz(h)) ? 'la' : 'las'} ${horaVoz(h)}`
const turnoVoz = (d) => (d.libre ? 'descanso' : `de ${horaVoz(d.entrada)} a ${horaVoz(d.salida)}`)

// Junta días seguidos que suenan igual: "de martes a viernes, 8 horas de tarde".
function agrupar(dias, voz) {
  const grupos = []
  for (const d of dias) {
    const g = grupos.at(-1)
    if (g && g.voz === voz(d) && mover(g.fin, 1) === d.fecha) { g.fin = d.fecha; g.n++ } else grupos.push({ voz: voz(d), d, ini: d.fecha, fin: d.fecha, n: 1 })
  }
  return grupos
}
const nombreDia = (f) => DIAS_VOZ[diaSemana(f)]
const diasVoz = (g) => (g.n === 1 ? nombreDia(g.ini) : g.n === 2 ? `${nombreDia(g.ini)} y ${nombreDia(g.fin)}` : `de ${nombreDia(g.ini)} a ${nombreDia(g.fin)}`)
const minutosDe = (d) => { const [a, b, c, e] = `${d.entrada}:${d.salida}`.split(':').map(Number); return (c * 60 + e - a * 60 - b + 1440) % 1440 || 1440 }
const jornadaVoz = (d) => (d.libre ? 'descanso' : `${horasVoz(minutosDe(d))} ${d.entrada < '12:00' ? 'de día' : d.entrada < '18:00' ? 'de tarde' : 'de noche'}`)

// Los turnos guardados y, desde hoy, los que faltan según el ciclo de la app (`estimado: true`).
// Lee una sola vez todo lo que necesita una respuesta. Devuelve (desde, hasta) => días.
// `fecha`: un día más lejano que también hace falta.
export async function leerTurnos(deps, fecha = deps.hoy()) {
  const hoy = deps.hoy()
  const [antes, despues] = [mover(hoy, -HISTORIA), mover(hoy, 37)]
  const fin = fecha > despues ? fecha : despues
  const filas = await deps.horario(fecha < antes ? fecha : antes, fin)
  const dias = [...filas, ...predecir(filas, hoy, fin).map((d) => ({ ...d, estimado: true }))].sort((a, b) => (a.fecha < b.fecha ? -1 : 1))
  return (desde, hasta) => dias.filter((d) => d.fecha >= desde && d.fecha <= hasta)
}
const fechasVoz = (g) => { const f = (x) => `${nombreDia(x)} ${fechaVoz(x)}`; return g.n === 1 ? `el ${f(g.ini)}` : `del ${f(g.ini)} al ${f(g.fin)}` }
// " Ojo, esto es un cálculo…": qué días de los que se dijeron no están guardados.
function avisoEstimado(dias, v) {
  const xs = dias.filter((d) => d.estimado)
  return xs.length ? ` ${v.estimado(xs.length === dias.length ? '' : enumerar(agrupar(xs, () => '').map(fechasVoz)))}` : ''
}

// El chiste de los fines de semana de 12 horas o de descanso. `v.burla` solo existe en el tono cercano, y cambia cada semana.
const burlaDe = (d, fin, v) => {
  const lunes = mover(fin, -diaSemana(fin))
  if (!v.burla || !(d.libre || minutosDe(d) >= 600)) return ''
  const finde = [5, 6, 0].includes(diaSemana(d.fecha))
  const frases = d.libre ? v.burla.descanso : v.burla.turno.filter((x) => finde || !/fin de semana/.test(x))
  return `, ${frases[Math.floor(Date.parse(lunes) / 6048e5) % frases.length]}`
}

// "lunes, 12 horas de día, de 6… a 6…. de martes a viernes, 8 horas de tarde…". El fin de semana sigue hasta el lunes si es el mismo turno.
function semanaVoz(desde, hasta, turnos, v, dichas = '') {
  const dias = turnos(desde, mover(hasta, 1))
  const sabado = mover(hasta, -1)
  const grupos = agrupar(dias, (d) => (d.libre ? 'descanso' : `${jornadaVoz(d)}, ${turnoVoz(d)}`)).filter((g) => g.ini <= hasta)
  const texto = grupos.map((g) => {
    const burla = g.fin >= sabado && (!g.d.libre || g.n > 1) ? burlaDe(g.d, hasta, v) : ''
    return `${diasVoz(g)}, ${g.voz}${burla && !dichas.includes(burla) ? burla : ''}`
  }).join('. ')
  return { texto, dias: grupos.length ? dias.filter((d) => d.fecha <= grupos.at(-1).fin) : [] }
}

// "¿Cuál es mi horario?": hoy, mañana y lo que sigue hasta el domingo, sin repetir días.
// El sábado y el domingo sigue con la semana que empieza.
export async function resumenHorario(deps, v) {
  const hoy = deps.hoy()
  const cerca = [hoy, mover(hoy, 1)]
  const turnos = await leerTurnos(deps)
  const dos = turnos(...cerca)
  const [a, b] = cerca.map((f, i) => {
    const d = dos.find((x) => x.fecha === f)
    return { nombre: `${i ? 'mañana' : 'hoy'} ${nombreDia(f)}`, voz: d && `${v.te} toca ${turnoVoz(d)}`, burla: d && diaSemana(f) >= 5 ? burlaDe(d, f, v) : '' }
  })
  const decir = (nombre, { voz, burla }) => `${mayuscula(nombre)} ${voz ? voz + burla : `no ${v.tienes} turno guardado`}.`
  if (a.voz !== b.voz && a.burla === b.burla) a.burla = ''
  const inicio = a.voz === b.voz ? decir(`${a.nombre} y ${b.nombre}`, { ...a, burla: a.burla || b.burla }) : `${decir(a.nombre, a)} ${decir(b.nombre, b)}`
  const desde = mover(hoy, 2)
  const sigue = semanaVoz(desde, mover(desde, 6 - diaSemana(desde)), turnos, v, inicio)
  return `${inicio} ${sigue.texto ? `${mayuscula(sigue.texto)}.` : `No ${v.tienes} más turnos guardados para los días que siguen.`}${avisoEstimado([...dos, ...sigue.dias], v)}`
}

async function responderHorario(q, texto, deps, v) {
  const hoy = deps.hoy()
  if (fechaDicha(texto, hoy) === false) return 'Esa fecha no existe en el calendario.'
  const r = rangoHorario(texto, hoy)
  const turnos = await leerTurnos(deps, r?.fecha)
  // "¿Cuándo es mi próximo descanso?" sin decir la semana. Los días seguidos son un solo descanso:
  // si hoy ya está descansando, lo dice y busca el que sigue después de ese.
  if (q.dato === 'proximo_descanso' && !r) {
    const libres = turnos(hoy, mover(hoy, 37)).filter((d) => d.libre)
    const grupos = agrupar(libres, () => '')
    const actual = grupos[0]?.ini === hoy ? grupos.shift() : null
    const cuando = (g) => (g.ini === mover(hoy, 1) ? `mañana, ${nombreDia(g.ini)} ${fechaVoz(g.ini)}${g.n > 1 ? `, hasta el ${nombreDia(g.fin)} ${fechaVoz(g.fin)}` : ''}` : fechasVoz(g))
    const [uno, dos] = grupos
    const ahora = actual ? `Hoy ${v.estas} en descanso${actual.n > 1 ? `, hasta ${actual.n === 2 ? 'mañana' : 'el'} ${nombreDia(actual.fin)} ${fechaVoz(actual.fin)}` : ''}. ` : ''
    if (!uno) return `${ahora}No ${v.tienes} ${actual ? 'más ' : ''}descansos guardados en los próximos días.`
    const otro = uno.n === 1 && dos // un día suelto: también sirve saber el que sigue
    const dichos = libres.filter((d) => [actual, uno, otro].some((g) => g && d.fecha >= g.ini && d.fecha <= g.fin))
    return `${ahora}${actual ? 'El próximo' : `${mayuscula(v.tu)} próximo descanso`} es ${cuando(uno)}.${otro ? ` Después, ${fechasVoz(otro)}.` : ''}${avisoEstimado(dichos, v)}`
  }
  // "¿A qué hora entro?" sin decir el día: el próximo turno que todavía sirve para esa pregunta.
  if (!r && q.dato !== 'descanso' && q.dato !== 'dias') {
    const ahora = `${hoy} ${deps.hora()}`
    const fin = (d) => `${d.salida <= d.entrada ? mover(d.fecha, 1) : d.fecha} ${d.salida}`
    const d = turnos(mover(hoy, -1), mover(hoy, 14)).find((x) => !x.libre && (q.dato === 'entrada' ? `${x.fecha} ${x.entrada}` : fin(x)) > ahora)
    if (!d) return `No ${v.tienes} turnos programados en los próximos días.`
    const dia = d.fecha === hoy ? 'Hoy' : d.fecha === mover(hoy, 1) ? 'Mañana' : d.fecha < hoy ? 'En el turno de anoche' : `El ${DIAS_VOZ[diaSemana(d.fecha)]}`
    return `${dia} ${v.entras} a ${conArticulo(d.entrada)} y ${v.sales} a ${conArticulo(d.salida)}.${avisoEstimado([d], v)}`
  }
  const { desde, hasta, nombre } = r ?? rangoHorario('semana', hoy)
  const dias = turnos(desde, hasta)
  const aviso = avisoEstimado(dias, v)
  const conFecha = (f) => `${DIAS_VOZ[diaSemana(f)]} ${fechaVoz(f)}`
  const fechas = desde === hasta ? '' : `, del ${conFecha(desde)} al ${conFecha(hasta)}`
  if (!dias.length) return `No ${v.tienes} horario guardado para ${nombre}${fechas}.`
  const Semana = `${mayuscula(nombre)}${fechas}`
  const [trabajas, descansas] = hasta < hoy ? [v.trabajaste, v.descansaste] : [v.trabajas, v.descansas]
  if (desde === hasta) {
    const [d] = dias
    const burla = !d.libre && d.fecha >= hoy ? burlaDe(d, d.fecha, v) : ''
    // "¿Qué turno me toca el 5 de enero?": el día en que cae, las horas y el turno.
    if (r.fecha) return `${mayuscula(nombre)} ${d.fecha < hoy ? v.teToco : `${v.te} toca`} ${d.libre ? 'descanso' : `turno de ${jornadaVoz(d)}, ${turnoVoz(d)}`}${burla}.${aviso}`
    return `${mayuscula(nombre)} ${d.libre ? `${v.tienes} descanso` : `${v.entras} a ${conArticulo(d.entrada)} y ${v.sales} a ${conArticulo(d.salida)}`}${burla}.${aviso}`
  }
  if (q.dato === 'descanso' || q.dato === 'proximo_descanso') {
    const libres = dias.filter((d) => d.libre).map((d) => DIAS_VOZ[diaSemana(d.fecha)])
    return `${Semana}, ${libres.length ? `${descansas} ${enumerar(libres)}` : 'no hay días de descanso'}.${aviso}`
  }
  if (q.dato === 'dias') {
    const grupos = agrupar(dias, turnoVoz)
    const nom = nombreDia
    const trabajo = dias.filter((d) => !d.libre)
    const libres = dias.filter((d) => d.libre).map((d) => nom(d.fecha))
    const sinDefinir = Array.from({ length: 7 }, (_, i) => mover(desde, i)).filter((f) => !dias.some((d) => d.fecha === f)).map(nom)
    const minutos = suma(trabajo, minutosDe)
    return (trabajo.length ? `${Semana}, ${trabajas} ${trabajo.length} ${trabajo.length === 1 ? 'día' : 'días'}, ${horasVoz(minutos)} en total: ${grupos.filter((g) => g.voz !== 'descanso').map((g) => `${diasVoz(g)}, ${g.voz}`).join('. ')}.` : `${Semana}, no hay turnos guardados.`) +
      (libres.length ? ` ${mayuscula(descansas)} ${enumerar(libres)}.` : '') + (sinDefinir.length ? ` Sin definir: ${enumerar(sinDefinir)}.` : '') + aviso
  }
  const s = semanaVoz(desde, hasta, turnos, v)
  return `${Semana}: ${s.texto}.${avisoEstimado(s.dias, v)}`
}

// El valor correcto en "cámbialo a 20 mil", "de 30 mil a 20 mil", "eran 20 mil, no 30 mil" o "no eran 30 mil sino 20 mil".
export function montoNuevo(texto) {
  const t = normalizar(texto)
  const partes = (/\bsino\b/.test(t) ? t.split(/\bsino\b/).at(-1) : t.replace(/(\d|mil|millon|millones|pesos|lucas?) no\b.*$/, '$1')).split(/\b(?:a|por|eran|era|fueron|fue|son)\b/)
  return partes.map(numero).filter((n) => n != null).at(-1) ?? null
}

// ---- Cierre de quincena ----
// Las cifras salen de cierre_quincena(), la misma función de la app.
const rangoVoz = (a, b) => (a === b ? `el ${fechaVoz(a)}` : a.slice(0, 7) === b.slice(0, 7) ? `del ${Number(a.slice(8))} al ${fechaVoz(b)}` : `del ${fechaVoz(a)} al ${fechaVoz(b)}`)

async function responderCierre(q, texto, deps, v, pesos) {
  const c = await deps.cierre(q.atras)
  if (!c) return 'El cierre de quincena todavía no está activo en la aplicación.'
  const { actual: a, anterior: b } = c
  const cual = `${c.en_curso ? 'En esta quincena' : 'En la quincena'}, ${rangoVoz(c.inicio, c.hasta)},`
  if (!Number(a.movimientos)) return `${cual} no hay movimientos registrados.`
  const pedidas = mencionadas(texto, c.categorias.map((x) => ({ ...x, nombre: x.categoria })))
  if (pedidas.length) return `${cual} ${v.has} gastado ${enumerar(pedidas.map((x) => `${pesos(x.actual)} en ${x.nombre}`))}.`
  const ahorro = a.ahorrado == null ? '' : Number(a.ahorrado) < 0 ? ` y ${v.has} sacado ${pesos(-a.ahorrado)} del ahorro` : ` y ${v.has} ahorrado ${pesos(a.ahorrado)}`
  let r = `${cual} ${v.has} ganado ${pesos(a.ganado)}${ahorro ? ', ' : ' y '}gastado ${pesos(a.gastado)}${ahorro}.`
  const mayores = c.categorias.filter((x) => Number(x.actual) > 0).slice(0, 3)
  if (mayores.length) r += ` Lo que más pesa: ${mayores.map((x) => `${x.categoria}, ${pesos(x.actual)}`).join('. ')}.`
  if (!b) return `${r} Todavía no hay una quincena anterior para comparar.`
  const dif = (x, mas, menos) => (x === 0 ? null : `${pesos(Math.abs(x))} ${x > 0 ? mas : menos}`)
  const gasto = dif(a.gastado - b.gastado, 'más', 'menos')
  const guardado = a.ahorrado != null && b.ahorrado != null ? dif(a.ahorrado - b.ahorrado, 'más', 'menos') : null
  return `${r} Frente a ${c.en_curso ? 'los mismos días de ' : ''}la anterior, ${v.has} gastado ${gasto ?? 'lo mismo'}${guardado ? ` y ahorrado ${guardado}` : ''}.${c.anterior_parcial ? ' La comparación es parcial, porque la quincena anterior no está registrada completa.' : ''}`
}

// ---- Deudas ----
const conSaldo = async (deps) => (await deps.deudas()).filter((d) => d.estado !== 'saldada' && Number(d.pendiente) > 0)

// "¿Cuánto debo?" sin nombrar a nadie: los nombres para preguntar si quiere el total o una persona.
// null si la pregunta ya es concreta ("¿a quién le debo?", "¿cuánto debo en total?") o si no hay entre quién escoger.
export async function faltaPersona(q, texto, deps) {
  if (q?.tema !== 'deudas' || !q.direccion || q.vencidas || /\bquien(es)?\b/.test(normalizar(texto)) || diceTotal(texto)) return null
  if (mencionadas(texto, await deps.terceros()).length) return null
  const nombres = await conDeuda(q.direccion, deps)
  return nombres.length > 1 ? nombres : null
}
export const conDeuda = async (direccion, deps) => [...new Set((await conSaldo(deps)).filter((d) => d.direccion === direccion).map((d) => d.tercero))]
export const diceTotal = (texto) => /\b(total|todo|todos|todas|cada|ambos|ambas)\b/.test(normalizar(texto))

// ---- Plan de dinero ----
// Las cifras salen de plan_dinero(), la misma función de la app. Solo recomienda: nunca mueve dinero.
async function responderPlan(q, texto, deps, v, pesos) {
  const [plan, r] = await Promise.all([deps.plan(), q.tema === 'disponible' ? deps.resumen() : null])
  const hasta = plan && `el pago del ${fechaVoz(plan.proximo_pago)}`
  if (r) {
    const cuentas = mencionadas(texto, r.cuentas)
    if (cuentas.length) return `${lista(cuentas.map((c) => `${c.nombre}: ${pesos(c.saldo)}`))}.`
    const c = plan?.comida
    if (c && mencionadas(texto, [{ nombre: c.categoria }]).length) {
      if (c.tope == null) return `${c.categoria} no tiene presupuesto. Se pone en la aplicación, en Planificación.`
      if (!(Number(c.para_gastar) > 0)) return `No queda plata para ${c.categoria} hasta ${hasta}. Este mes ${v.llevas} ${pesos(c.gastado)} de ${pesos(c.tope)}.`
      return `Para ${c.categoria} ${v.tienes} ${pesos(c.para_gastar)} hasta ${hasta}, unos ${pesos(c.por_dia)} por día.`
    }
    if (mencionadas(texto, r.topes.map((x) => ({ nombre: x.categoria }))).length) return responder({ tema: 'topes' }, texto, deps, v, pesos)
    if (!plan) return `${v.Tienes} ${pesos(r.saldo_libre)} disponibles, ya descontando ${pesos(r.fijos_pendientes)} de gastos fijos pendientes.`
  }
  if (!plan) return 'El plan de ahorro todavía no está activo en la aplicación.'
  if (Number(plan.faltante) > 0) return `Hasta ${hasta} faltan ${pesos(plan.faltante)} para cubrir lo planeado, así que no queda plata libre ni para pasar al ahorro.`
  const comida = Number(plan.comida?.para_gastar) > 0 ? `${pesos(plan.comida.para_gastar)} para ${plan.comida.categoria}` : ''
  const ahorro = Number(plan.ahorro)
  if (q.tema === 'disponible')
    return `Hasta ${hasta} ${v.te} quedan ${pesos(plan.libre)} libres, ya apartando lo que falta por pagar${comida ? `, ${comida}` : ''}${ahorro > 0 ? ` y ${pesos(ahorro)} para el ahorro` : ''}.`
  if (!plan.cuenta_ahorro) return 'Falta elegir la cuenta de ahorro. Se hace en la aplicación, en Planificación, Mi Plan.'
  const nombre = plan.cuenta_ahorro.nombre
  const quedan = `${v.Te} quedarían ${comida ? `${comida} y ` : ''}${pesos(plan.libre)} libres hasta ${hasta}.`
  if (!(ahorro > 0)) return `${Number(plan.ya_ahorrado) > 0 ? `En esta quincena ya ${v.has} pasado ${pesos(plan.ya_ahorrado)} a ${nombre}, no hace falta pasar más.` : `Por ahora no sobra plata para pasar a ${nombre}.`} ${quedan}`
  const de = plan.desde ?? []
  const origen = de.length > 1 ? `: ${enumerar(de.map((x) => `${pesos(x.monto)} desde ${x.nombre}`))}` : de.length ? ` desde ${de[0].nombre}` : ''
  return `${v.Puedes} pasar ${pesos(ahorro)} a ${nombre}${origen}. ${quedan} Es una recomendación, no he movido nada.`
}

// Devuelve el texto de la respuesta. `v` trae las palabras del tono (te/le, tienes/tiene…).
export async function responder(q, texto, deps, v, pesos) {
  switch (q.tema) {
    case 'saldo':
    case 'cuentas': {
      const r = await deps.resumen()
      if (!r.cuentas.length) return v.sinCuentas
      const pedidas = mencionadas(texto, r.cuentas)
      const detalle = (xs) => `${lista(xs.map((c) => `${c.nombre}: ${pesos(c.saldo)}`), 12)}.`
      if (pedidas.length) return detalle(pedidas)
      // Nombró una cuenta que no se reconoce: mejor decir todas que contestar el total como si fuera esa.
      if (q.tema === 'saldo' && CUENTA_NOMBRADA.test(normalizar(texto))) return `${v.sinCuenta} ${detalle(r.cuentas)}`
      if (q.tema === 'cuentas') return `${detalle(r.cuentas)}${r.cuentas.length > 1 ? ` En total, ${pesos(r.saldo_total)}.` : ''}`
      return v.saldo(pesos(r.saldo_total)) + (Number(r.fijos_pendientes) > 0 ? v.fijos(pesos(r.fijos_pendientes), pesos(r.saldo_libre)) : '')
    }
    case 'ahorro':
    case 'disponible':
      return responderPlan(q, texto, deps, v, pesos)
    case 'ritmo': {
      const r = await deps.resumen()
      const dias = r.dias_saldo != null ? ` A ese ritmo, ${v.tu} saldo alcanza para unos ${r.dias_saldo} días.` : ''
      return `En los últimos 30 días ${v.has} gastado en promedio ${pesos(r.gasto_diario)} por día.${dias}`
    }
    case 'deudas': {
      const todas = await conSaldo(deps)
      const personas = mencionadas(texto, await deps.terceros()).map((p) => p.nombre)
      const hoy = deps.hoy()
      const filas = todas.filter((d) =>
        (!personas.length || personas.includes(d.tercero)) && (!q.vencidas || (d.estado === 'activa' && d.fecha_limite && d.fecha_limite < hoy)))
      const decirGrupo = (dir) => {
        const xs = filas.filter((d) => d.direccion === dir)
        const quien = dir === 'me_deben' ? `${v.Te} deben` : v.Debes
        const que = q.vencidas ? ' en deudas vencidas' : ''
        if (!xs.length) return dir === 'me_deben' ? `No ${v.te} deben plata${que}.` : `No ${v.debes} plata${que}.`
        const grupos = [...Map.groupBy(xs, (d) => d.tercero)]
          .map(([nombre, ds]) => ({ nombre, total: suma(ds, (d) => d.pendiente), pausa: ds.every((d) => d.estado === 'pausada') }))
          .sort((a, b) => b.total - a.total)
        const detalle = grupos.map((g) => (dir === 'me_deben' ? `${g.nombre} ${v.te} debe ${pesos(g.total)}` : `A ${g.nombre} le ${v.debes} ${pesos(g.total)}`) + (g.pausa ? ', en pausa' : ''))
        if (grupos.length === 1) return `${detalle[0]}.`
        return `${quien} ${pesos(suma(grupos, (g) => g.total))}${que} en total. ${lista(detalle)}.`
      }
      if (personas.length && !filas.some((d) => !q.direccion || d.direccion === q.direccion)) return v.sinDeudaCon
      if (q.direccion) return decirGrupo(q.direccion)
      return `${decirGrupo('me_deben')} ${decirGrupo('debo')}`
    }
    case 'metas': {
      const todas = (await deps.metas()).filter((m) => m.activa)
      if (!todas.length) return `No ${v.tienes} metas de ahorro activas.`
      const pedidas = mencionadas(texto, todas)
      return `${lista((pedidas.length ? pedidas : todas).map((m) => {
        const falta = Number(m.objetivo) - Number(m.ahorrado)
        return falta <= 0 ? `${m.nombre}: meta cumplida, con ${pesos(m.ahorrado)}` : `${m.nombre}: ${v.llevas} ${pesos(m.ahorrado)} de ${pesos(m.objetivo)} y faltan ${pesos(falta)}`
      }))}.`
    }
    case 'topes': {
      const { topes } = await deps.resumen()
      if (!topes.length) return `No ${v.tienes} topes de gasto configurados.`
      const pedidos = mencionadas(texto, topes.map((x) => ({ ...x, nombre: x.categoria })))
      return `${lista((pedidos.length ? pedidos : topes).map((x) => {
        const queda = Number(x.tope) - Number(x.gastado)
        return `${x.categoria}: ${v.llevas} ${pesos(x.gastado)} de ${pesos(x.tope)}, ${queda >= 0 ? `quedan ${pesos(queda)}` : `${pesos(-queda)} por encima del tope`}`
      }))}.`
    }
    case 'fijos': {
      const { recurrentes = [], fijos_pendientes } = await deps.resumen()
      const xs = recurrentes.filter((r) => r.tipo === 'egreso')
      if (!xs.length) return `No ${v.tienes} gastos fijos pendientes este mes.`
      return `${v.Te} faltan ${pesos(fijos_pendientes)} en gastos fijos este mes. ${lista(xs.map((r) => `${r.nombre}: ${pesos(r.monto)}`))}.`
    }
    case 'ultimos': {
      const t = normalizar(texto)
      // "Los de ayer", "los de esta semana" o "los de diciembre": solo ese periodo.
      const p = /\b(hoy|ayer|semana|mes|ano)\b/.test(t) || MESES_NOMBRE.some((n) => t.includes(n)) ? periodo(texto, deps.hoy()) : null
      const pedidos = numero(t.replace(/\b(hoy|ayer)\b.*/, ''))
      const cuantos = pedidos ? Math.min(pedidos, 10) : /\bultim[oa] (movimiento|gasto|ingreso|compra|pago|transaccion|que)\b/.test(t) ? 1 : 5
      const xs = await deps.ultimosMovimientos(q.tipo, cuantos, p)
      if (!xs.length) return p ? `No hay movimientos registrados ${/^(hoy|ayer|en )/.test(p.nombre) ? p.nombre : `en ${p.nombre}`}.` : 'No hay movimientos registrados.'
      return `${lista(xs.map((m) => `${fechaVoz(m.fecha)}, ${{ egreso: 'gasto', ingreso: 'ingreso', transferencia: 'transferencia' }[m.tipo]} de ${pesos(m.monto)}${detalleMov(m)}`), 10)}.`
    }
    case 'totales':
    case 'balance': {
      const p = periodo(texto, deps.hoy())
      const [movs, { categorias }] = await Promise.all([deps.movimientos(p.desde, p.hasta), deps.catalogos()])
      const de = (tipo) => movs.filter((m) => m.tipo === tipo)
      if (q.tema === 'balance') {
        const i = suma(de('ingreso'), (m) => m.monto), e = suma(de('egreso'), (m) => m.monto)
        return `${mayuscula(p.nombre)} ${v.has} recibido ${pesos(i)} y gastado ${pesos(e)}. El balance es ${pesos(i - e)}.`
      }
      const verbo = q.tipo === 'ingreso' ? 'recibido' : 'gastado'
      const pedidas = mencionadas(texto, categorias.filter((c) => c.tipo === q.tipo))
      const xs = de(q.tipo).filter((m) => !pedidas.length || pedidas.some((c) => c.id === m.categoria_id))
      const en = pedidas.length ? ` en ${pedidas.map((c) => c.nombre).join(' y ')}` : ''
      if (!xs.length) return `${mayuscula(p.nombre)} no ${v.has} ${q.tipo === 'ingreso' ? 'registrado ingresos' : 'registrado gastos'}${en}.`
      const base = `${mayuscula(p.nombre)} ${v.has} ${verbo} ${pesos(suma(xs, (m) => m.monto))}${en}.`
      if (pedidas.length) return base
      const nombres = Object.fromEntries(categorias.map((c) => [c.id, c.nombre]))
      const grupos = [...Map.groupBy(xs, (m) => nombres[m.categoria_id] ?? 'Sin categoría')].map(([n, ms]) => [n, suma(ms, (m) => m.monto)]).sort((a, b) => b[1] - a[1])
      return `${base} ${q.detalle ? 'Lo que más pesa' : 'Lo principal'}: ${grupos.slice(0, q.detalle ? 5 : 3).map(([n, x]) => `${n}, ${pesos(x)}`).join('. ')}.`
    }
    case 'cierre':
      return responderCierre(q, texto, deps, v, pesos)
    case 'nomina':
      return responderNomina(q, deps, v, pesos)
    case 'horario':
      return responderHorario(q, texto, deps, v)
    case 'resumen': {
      const r = await deps.resumen()
      return `${v.saldo(pesos(r.saldo_total))} Este mes ${v.has} recibido ${pesos(r.mes.ingresos)} y gastado ${pesos(r.mes.egresos)}. ` +
        `En deudas activas, ${v.te} deben ${pesos(r.deudas.me_deben)} y ${v.debes} ${pesos(r.deudas.debo)}.` +
        (Number(r.fijos_pendientes) > 0 ? ` Quedan por pagar ${pesos(r.fijos_pendientes)} en gastos fijos.` : '')
    }
  }
  return null
}
export const enumerar = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}` : xs[0])
const mayuscula = (s) => s[0].toUpperCase() + s.slice(1)
