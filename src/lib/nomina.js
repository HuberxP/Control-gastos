// Nómina quincenal estimada (ESX). Funciones puras: reciben datos y devuelven cifras, sin pantalla ni base de datos.
// La usan Jornada, el PDF de marcaciones, la comparación de colilla y la función de Alexa.
//
// Ningún valor de pago está fijo aquí: salario, divisor, recargos, aportes, turnos y conceptos llegan en `datos`:
//   marcaciones: [{ id, entrada, salida, turno, compensatorio }]   turno y compensatorio nulos = sin definir
//   parametros:  [{ clave, valor, desde: 'AAAA-MM-DD' }]           cada valor rige desde su fecha
//   opciones:    ver OPCIONES
//   conceptos:   [{ id, nombre, tipo, versiones: [{ id, desde: quincena, valor, suma_base, aplica, quincenas, activo }] }]
//   ajustes:     [{ concepto_id, quincena, valor }]                solo para esa quincena
// Una quincena se identifica por los días trabajados: '2026-12-1' (1 al 15) o '2026-12-2' (16 al último día).
import { diaIso, esFestivo, minimoDe, moverQuincena, rangoPeriodo, sumarDias } from './laboral.js'

// ---------- Configuración ----------
export const PARAMETROS = [
  ['salario_mensual', 'Salario mensual', 'pesos'],
  ['transporte_quincena', 'Auxilio de transporte por quincena', 'pesos'],
  ['divisor', 'Divisor del valor hora', 'horas'],
  ['horas_dia', 'Horas ordinarias por día', 'horas'],
  ['jornada_semanal', 'Jornada semanal', 'horas'],
  ['noche_inicio', 'Inicio del horario nocturno', 'hora'],
  ['noche_fin', 'Fin del horario nocturno', 'hora'],
  ['recargo_dominical', 'Recargo dominical y festivo', '%'],
  ['recargo_nocturno', 'Recargo nocturno', '%'],
  ['recargo_nocturno_dominical_empresa', 'Recargo nocturno en domingo o festivo (empresa)', '%'],
  ['extra_diurna', 'Recargo de hora extra diurna', '%'],
  ['extra_nocturna', 'Recargo de hora extra nocturna', '%'],
  ['salud', 'Aporte a salud', '%'],
  ['pension', 'Aporte a pensión', '%'],
  ['minutos_hora_adicional', 'Minutos para ganar una hora adicional', 'min'],
  ['extras_semana', 'Horas extra por semana antes de avisar', 'horas'],
]
export const OPCIONES = {
  turnos: ['06:00-14:00', '14:00-22:00', '22:00-06:00', '06:00-18:00', '18:00-06:00', '09:00-18:00', '09:00-19:00'],
  dominical: 'inicio', // 'inicio' = manda el día en que empieza el turno; 'calendario' = se separa a medianoche
  factores: 'empresa', // 'empresa' o 'ley', en los recargos donde difieren
  descontar_tarde: false,
  ley_domingos: false, // incluir domingos con compensatorio en las horas ley
  festivos_agregados: [],
  festivos_quitados: [],
}
export const opcionesDe = (o) => ({ ...OPCIONES, ...(o || {}) })

// Valor vigente en una fecha. Antes de la primera fecha registrada se usa la primera.
export function vigente(parametros, clave, fecha) {
  const filas = parametros.filter((p) => p.clave === clave).sort((a, b) => (a.desde < b.desde ? -1 : 1))
  const f = filas.filter((p) => p.desde <= fecha).at(-1) ?? filas[0]
  return f ? Number(f.valor) : null
}
export const parametrosFaltantes = (parametros) => PARAMETROS.filter(([k]) => !parametros.some((p) => p.clave === k)).map(([, nombre]) => nombre)

// ---------- Quincenas ----------
export const claveQuincena = ({ ym, tipo }) => `${ym}-${tipo === 'q1' ? 1 : 2}`
export const quincenaDeClave = (q) => ({ ym: q.slice(0, 7), tipo: q.endsWith('1') ? 'q1' : 'q2' })
export const quincenaDeFecha = (f) => `${f.slice(0, 7)}-${Number(f.slice(8)) <= 15 ? 1 : 2}`
export const rangoQuincena = (q) => { const { ym, tipo } = quincenaDeClave(q); return rangoPeriodo(ym, tipo) }
export const sumarQuincenas = (q, n) => claveQuincena(moverQuincena(quincenaDeClave(q), n))
// Días cuyas marcaciones hacen falta: la quincena más las semanas completas (lunes a domingo) que toca,
// y un día después por si alguien llegó tarde, pasada la medianoche, a un turno del domingo.
export const rangoMarcaciones = ({ desde, hasta }) => ({ desde: sumarDias(desde, 1 - diaIso(desde)), hasta: sumarDias(hasta, 8 - diaIso(hasta)) })

// ---------- Paso 1. Limpiar marcas ----------
// El tiempo se maneja en minutos enteros de la hora de Colombia (los segundos no cuentan).
const DIA = 1440, REPETIDA = 5, MAX_TURNO = 20 * 60
export const aMinutos = (ts) => Math.floor(new Date(ts).getTime() / 60000) - 300
const fechaDe = (min) => new Date(Math.floor(min / DIA) * 864e5).toISOString().slice(0, 10)
const pad = (n) => String(n).padStart(2, '0')
export const horaDe = (min) => { const m = ((min % DIA) + DIA) % DIA; return `${pad(Math.floor(m / 60))}:${pad(m % 60)}` }

// marcas: [{ tipo: 'entrada' | 'salida', min, fila }]. Une cada entrada con su salida; lo que no tiene pareja queda incompleto.
export function unirMarcas(marcas) {
  // Con la misma hora, la salida de un turno va antes de la entrada del siguiente.
  const orden = [...marcas].sort((a, b) => a.min - b.min || (a.tipo === b.tipo ? 0 : a.tipo === 'salida' ? -1 : 1))
  const limpias = []
  for (const m of orden) {
    const previa = limpias.at(-1)
    if (previa?.tipo === m.tipo && m.min - previa.min < REPETIDA) { previa.filas.push(m.fila); continue }
    limpias.push({ ...m, filas: [m.fila] })
  }
  const turnos = []
  for (let i = 0; i < limpias.length; i++) {
    const m = limpias[i], sig = limpias[i + 1]
    if (m.tipo === 'entrada' && sig?.tipo === 'salida' && sig.min - m.min <= MAX_TURNO) {
      turnos.push({ entrada: m.min, salida: sig.min, filas: [...m.filas, ...sig.filas] }); i++
    } else turnos.push({ entrada: m.tipo === 'entrada' ? m.min : null, salida: m.tipo === 'salida' ? m.min : null, filas: m.filas })
  }
  return turnos.map(({ filas, ...t }) => ({ ...t, filas: [...new Set(filas.filter(Boolean))] }))
}
export const marcasDe = (marcaciones) => marcaciones.flatMap((fila) => [
  ...(fila.entrada ? [{ tipo: 'entrada', min: aMinutos(fila.entrada), fila }] : []),
  ...(fila.salida ? [{ tipo: 'salida', min: aMinutos(fila.salida), fila }] : [])])

// ---------- Paso 2. Turno programado ----------
const RE_TURNO = /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/
const deHora = (h) => { const [a, b] = h.split(':').map(Number); return a * 60 + b }
export const turnoValido = (t) => RE_TURNO.test(t) && t.slice(0, 5) !== t.slice(6)
export const duracionTurno = (t) => { const [a, b] = t.split('-').map(deHora); return (b - a + DIA) % DIA || DIA }

// Inicio más cercano a la entrada y, entre los que empiezan a esa hora, el fin más tardío que no pase de la salida.
// Si salió antes de que terminara cualquiera, el que termina primero.
export function sugerirTurno(entrada, salida, turnos) {
  const dia = Math.floor(entrada / DIA)
  const opciones = turnos.filter(turnoValido).flatMap((turno) => [-1, 0, 1].map((d) => {
    const ini = (dia + d) * DIA + deHora(turno.slice(0, 5))
    return { turno, ini, fin: ini + duracionTurno(turno), lejos: Math.abs(ini - entrada) }
  }))
  if (!opciones.length) return null
  const cerca = Math.min(...opciones.map((o) => o.lejos))
  const mejores = opciones.filter((o) => o.lejos === cerca).sort((a, b) => a.fin - b.fin)
  return mejores.filter((o) => o.fin <= salida).at(-1) ?? mejores[0]
}

// ---------- Paso 3. Horas adicionales ----------
export const horasAdicionales = (minutosDespues, minimo = 45) => Math.max(0, Math.floor((minutosDespues + 60 - minimo) / 60))

// ---------- Paso 4. Clasificar ----------
export const esDomingoOFestivo = (fecha, op) =>
  diaIso(fecha) === 7 || op.festivos_agregados.includes(fecha) || (esFestivo(fecha) && !op.festivos_quitados.includes(fecha))

// Parte el turno en tramos seguidos del mismo tipo: [{ dia, extra, dom, noc, min }], en orden.
export function clasificar(ini, minutos, datos) {
  const op = opcionesDe(datos.opciones), inicio = fechaDe(ini)
  const p = (k) => vigente(datos.parametros, k, inicio) ?? 0
  const ordinarias = p('horas_dia') * 60, nocheIni = p('noche_inicio') * 60, nocheFin = p('noche_fin') * 60
  const tramos = []
  for (let i = 0; i < minutos; i++) {
    const t = ini + i, reloj = ((t % DIA) + DIA) % DIA
    const dia = op.dominical === 'calendario' ? fechaDe(t) : inicio
    const extra = i >= ordinarias, noc = reloj >= nocheIni || reloj < nocheFin
    const u = tramos.at(-1)
    if (u && u.dia === dia && u.extra === extra && u.noc === noc) u.min++
    else tramos.push({ dia, extra, dom: esDomingoOFestivo(dia, op), noc, min: 1 })
  }
  return tramos
}

const LEJOS = 90 // minutos entre la entrada y el turno sugerido para pedir revisión
// Convierte las marcaciones en turnos calculados, del más antiguo al más reciente.
export function armarTurnos(datos, ahora = Date.now()) {
  const op = opcionesDe(datos.opciones), limite = aMinutos(ahora)
  const asignar = ({ entrada, salida, filas }) => {
    const manual = filas.find((f) => f.turno)?.turno ?? null
    const base = { entrada, salida, filas, manual: !!manual, compensatorio: filas.find((f) => f.compensatorio != null)?.compensatorio ?? null }
    if (entrada == null || salida == null) {
      const enCurso = entrada != null && limite >= entrada && limite - entrada <= MAX_TURNO
      return { ...base, estado: enCurso ? 'en_curso' : 'incompleto', dia: fechaDe(entrada ?? salida) }
    }
    const t = sugerirTurno(entrada, salida, manual ? [manual] : op.turnos)
    return t ? { ...base, ...t, estado: 'completo', dia: fechaDe(t.ini) } : { ...base, estado: 'incompleto', dia: fechaDe(entrada) }
  }
  const turnos = []
  for (const u of unirMarcas(marcasDe(datos.marcaciones))) {
    const t = asignar(u), previo = turnos.at(-1)
    // Una salida corta a mitad de turno deja dos parejas de marcas del mismo turno: se cuentan una sola vez.
    if (previo?.estado === 'completo' && t.estado === 'completo' && !t.manual && !previo.manual && t.ini < previo.fin)
      turnos[turnos.length - 1] = { ...asignar({ entrada: previo.entrada, salida: t.salida, filas: [...previo.filas, ...t.filas] }), unido: true }
    else turnos.push(t)
  }
  return turnos.map((t) => {
    if (t.estado !== 'completo') return { ...t, tramos: [], minutos: 0, adicionales: 0 }
    const despues = t.salida - t.fin
    const adicionales = horasAdicionales(despues, vigente(datos.parametros, 'minutos_hora_adicional', t.dia) ?? 45)
    const minutos = t.fin - t.ini + adicionales * 60
    return { ...t, despues, adicionales, minutos, tarde: Math.max(0, t.entrada - t.ini), antes: Math.max(0, -despues), tramos: clasificar(t.ini, minutos, datos) }
  })
}

// ---------- Factores sobre el valor hora ----------
export const TIPOS = [
  ['ord_diu', 'Ordinaria diurna'],
  ['ord_noc', 'Recargo nocturno'],
  ['extra_diu', 'Extra diurna'],
  ['extra_noc', 'Extra nocturna'],
  ['extra_dom_diu', 'Extra diurna dom/fest'],
  ['extra_dom_noc', 'Extra nocturna dom/fest'],
  ['dom_diu_sin', 'Dom/fest diurna sin compensatorio'],
  ['dom_diu_con', 'Dom/fest diurna con compensatorio'],
  ['dom_diu_duda', 'Dom/fest diurna, compensatorio por definir'],
  ['dom_noc_sin', 'Dom/fest nocturna sin compensatorio'],
  ['dom_noc_con', 'Dom/fest nocturna con compensatorio'],
  ['dom_noc_duda', 'Dom/fest nocturna, compensatorio por definir'],
  ['ley_diu', 'Horas ley diurnas'],
  ['ley_noc', 'Horas ley nocturnas'],
  ['tarde', 'Descuento por minutos no trabajados'],
]
export function factoresDe(datos, fecha) {
  const p = (k) => (vigente(datos.parametros, k, fecha) ?? 0) / 100
  const D = p('recargo_dominical'), diu = 1 + p('extra_diurna'), noc = 1 + p('extra_nocturna')
  const nocDom = opcionesDe(datos.opciones).factores === 'ley' ? p('recargo_nocturno') : p('recargo_nocturno_dominical_empresa')
  return {
    ord_diu: 0, ord_noc: p('recargo_nocturno'), extra_diu: diu, extra_noc: noc, extra_dom_diu: diu + D, extra_dom_noc: noc + D,
    dom_diu_con: D, dom_diu_sin: 1 + D, dom_noc_con: D + nocDom, dom_noc_sin: 1 + D + nocDom, ley_diu: diu, ley_noc: noc, tarde: -1,
  }
}
export const valorHora = (datos, fecha) => { const d = vigente(datos.parametros, 'divisor', fecha); return d > 0 ? (vigente(datos.parametros, 'salario_mensual', fecha) ?? 0) / d : 0 }

const tipoDe = (t, comp) => {
  const noc = t.noc ? 'noc' : 'diu'
  if (t.extra) return `extra_${t.dom ? 'dom_' : ''}${noc}`
  return t.dom ? `dom_${noc}_${comp}` : `ord_${noc}`
}

// Suma horas y valor por tipo. Con el compensatorio sin definir usa `suponer(turno)` ('con' | 'sin') y lo deja en su propia fila.
class Filas {
  constructor(datos) { this.datos = datos; this.mapa = {} }
  sumar(clave, min, fecha, como = clave) {
    const factor = factoresDe(this.datos, fecha)[como]
    const f = (this.mapa[clave] ??= { clave, min: 0, valor: 0, factores: [] })
    f.min += min
    f.valor += (min / 60) * factor * valorHora(this.datos, fecha)
    if (!f.factores.some((x) => Math.abs(x - factor) < 1e-9)) f.factores.push(factor)
  }
  lista() { return TIPOS.filter(([k]) => this.mapa[k]).map(([k, nombre]) => ({ ...this.mapa[k], nombre })) }
}

// ---------- Paso 5. Horas ley ----------
const lunesDe = (f) => sumarDias(f, 1 - diaIso(f))
// Ordinarias de lunes a sábado que pasan de la jornada semanal. Se toman las últimas de la semana y se pagan
// en la quincena donde cae el sábado. Las extras nunca cuentan.
export function horasLey(turnos, datos, { desde, hasta }, suponer = () => 'con') {
  const op = opcionesDe(datos.opciones), semanas = {}
  for (const t of turnos) for (const x of t.tramos) {
    if (x.extra) continue
    const conComp = t.compensatorio == null ? suponer(t) === 'con' : t.compensatorio
    if (diaIso(x.dia) === 7 && !(op.ley_domingos && conComp)) continue
    ;(semanas[lunesDe(x.dia)] ??= []).push(x)
  }
  const out = []
  for (const [lunes, tramos] of Object.entries(semanas)) {
    const sabado = sumarDias(lunes, 5)
    if (sabado < desde || sabado > hasta) continue
    let exceso = tramos.reduce((a, x) => a + x.min, 0) - (vigente(datos.parametros, 'jornada_semanal', sabado) ?? Infinity) * 60
    for (const x of [...tramos].reverse()) {
      if (exceso <= 0) break
      const min = Math.min(exceso, x.min)
      out.push({ sabado, noc: x.noc, min }); exceso -= min
    }
  }
  return out
}

// ---------- Paso 7. Conceptos de Configuración ----------
// Versión de un concepto en una quincena: la última que se guardó entre las que ya rigen. Así un valor nuevo
// rige desde su quincena en adelante y el historial no se pierde.
export const versionVigente = (concepto, q) => concepto.versiones.filter((v) => v.desde <= q).sort((a, b) => a.id - b.id).at(-1) ?? null
const aplicaEn = (v, q) => v.aplica === 'cada' || (v.aplica === 'q1' && q.endsWith('1')) || (v.aplica === 'q2' && q.endsWith('2')) || (v.aplica === 'elegidas' && (v.quincenas || []).includes(q))

// origen: 'ajustado' | 'configuracion' | 'sin_configurar' | 'no_aplica'
export function valorConcepto(concepto, q, ajustes = []) {
  const v = versionVigente(concepto, q)
  const configurado = v && v.valor != null
  const suma_base = concepto.tipo === 'ingreso' && !!v?.suma_base
  const deConfig = !configurado ? { valor: 0, origen: 'sin_configurar' } : v.activo && aplicaEn(v, q) ? { valor: Number(v.valor), origen: 'configuracion' } : { valor: 0, origen: 'no_aplica' }
  const ajuste = ajustes.find((a) => a.concepto_id === concepto.id && a.quincena === q)
  return { id: concepto.id, clave: `c:${concepto.id}`, nombre: concepto.nombre, tipo: concepto.tipo, suma_base, ...(ajuste ? { valor: Number(ajuste.valor), origen: 'ajustado', configurado: deConfig } : deConfig) }
}

// Historial para mostrar: cada versión con el tramo en que realmente rige. `hasta` null = sigue vigente;
// `reemplazada` = otra guardada después la cubrió por completo.
export function historialConcepto(concepto) {
  const vs = concepto.versiones.filter((v) => v.valor != null).sort((a, b) => a.id - b.id)
  return vs.map((v, i) => {
    const corte = vs.slice(i + 1).map((x) => x.desde).sort()[0]
    return { ...v, reemplazada: corte != null && corte <= v.desde, hasta: corte == null ? null : sumarQuincenas(corte, -1) }
  }).reverse()
}

// Desde qué quincena proponer que rija un cambio: la actual o, si se eligen quincenas nuevas anteriores, la primera de ellas.
export function desdeSugerido(actual, aplica, quincenas, anteriores = []) {
  const nuevas = aplica === 'elegidas' ? quincenas.filter((q) => !anteriores.includes(q) && q < actual).sort() : []
  return nuevas[0] ?? actual
}

// ---------- Pasos 6 y 7. Pago ----------
export function liquidar({ salario, transporte, filas, conceptos, salud, pension }) {
  const suma = (xs) => xs.reduce((a, x) => a + x.valor, 0)
  const ley = suma(filas.filter((f) => f.clave.startsWith('ley_')))
  const recargos = suma(filas) - ley // extras, recargos y, si se activó, el descuento por minutos no trabajados
  const ingresos = conceptos.filter((c) => c.tipo === 'ingreso')
  const descuentos = suma(conceptos.filter((c) => c.tipo === 'descuento'))
  const devengado = salario + transporte + recargos + ley + suma(ingresos)
  const base = salario + recargos + suma(ingresos.filter((c) => c.suma_base))
  const aSalud = base * salud / 100, aPension = base * pension / 100
  return { salario, transporte, recargos, ley, devengado, base, salud: aSalud, pension: aPension, descuentos, neto: devengado - aSalud - aPension - descuentos }
}

function calcular(datos, q, turnos, suponer) {
  const rango = rangoQuincena(q), op = opcionesDe(datos.opciones)
  const p = (k) => vigente(datos.parametros, k, rango.desde) ?? 0
  const filas = new Filas(datos)
  for (const t of turnos) {
    if (t.dia < rango.desde || t.dia > rango.hasta) continue
    const comp = t.compensatorio == null ? null : t.compensatorio ? 'con' : 'sin'
    for (const x of t.tramos) filas.sumar(tipoDe(x, comp ?? 'duda'), x.min, x.dia, tipoDe(x, comp ?? suponer(t)))
    if (op.descontar_tarde && t.tarde + t.antes > 0) filas.sumar('tarde', t.tarde + t.antes, t.dia)
  }
  for (const x of horasLey(turnos, datos, rango, suponer)) filas.sumar(x.noc ? 'ley_noc' : 'ley_diu', x.min, x.sabado)
  const lista = filas.lista()
  const conceptos = datos.conceptos.map((c) => valorConcepto(c, q, datos.ajustes))
  return { filas: lista, conceptos, ...liquidar({ salario: p('salario_mensual') / 2, transporte: p('transporte_quincena'), filas: lista, conceptos, salud: p('salud'), pension: p('pension') }) }
}

const pendiente = (t) => t.compensatorio == null && t.tramos.some((x) => x.dom && !x.extra)
const PAGO = ['salario', 'transporte', 'recargos', 'ley', 'devengado', 'base', 'salud', 'pension', 'descuentos', 'neto']

// Estimación de una quincena. Si falta saber algún compensatorio, cada cifra es un rango { min, max }.
export function estimarQuincena(datos, q, ahora = Date.now()) {
  const rango = rangoQuincena(q), turnos = armarTurnos(datos, ahora)
  const conTodos = calcular(datos, q, turnos, () => 'con')
  // Cada turno sin definir mueve el neto por separado: se elige para cada uno lo que da menos y lo que da más.
  const bajo = new Map(), alto = new Map()
  for (const t of turnos.filter(pendiente)) {
    const sube = calcular(datos, q, turnos, (x) => (x === t ? 'sin' : 'con')).neto >= conTodos.neto
    bajo.set(t, sube ? 'con' : 'sin'); alto.set(t, sube ? 'sin' : 'con')
  }
  const hay = bajo.size > 0
  const a = hay ? calcular(datos, q, turnos, (t) => bajo.get(t)) : conTodos
  const b = hay ? calcular(datos, q, turnos, (t) => alto.get(t)) : conTodos
  const par = (x, y) => ({ min: Math.min(x, y), max: Math.max(x, y) })
  const propios = turnos.filter((t) => t.dia >= rango.desde && t.dia <= rango.hasta)
  const claves = TIPOS.map(([k]) => k).filter((k) => [a, b].some((r) => r.filas.some((f) => f.clave === k)))
  const filas = claves.map((k) => {
    const x = a.filas.find((f) => f.clave === k), y = b.filas.find((f) => f.clave === k)
    return { clave: k, nombre: (x || y).nombre, min: Math.max(x?.min ?? 0, y?.min ?? 0), factores: [...new Set([...(x?.factores ?? []), ...(y?.factores ?? [])])].sort((m, n) => m - n), valor: par(x?.valor ?? 0, y?.valor ?? 0) }
  })
  return {
    quincenas: [q], ...rango, turnos: propios, filas, conceptos: a.conceptos,
    pago: Object.fromEntries(PAGO.map((k) => [k, par(a[k], b[k])])),
    porDefinir: propios.filter(pendiente), tot: totales(propios), avisos: avisosDe(datos, turnos, rango), faltan: parametrosFaltantes(datos.parametros),
  }
}

function totales(turnos) {
  const suma = (f) => turnos.reduce((a, t) => a + t.tramos.filter(f).reduce((b, x) => b + x.min, 0), 0)
  return {
    dias: new Set(turnos.filter((t) => t.minutos > 0).map((t) => t.dia)).size, turnos: turnos.length,
    contadas: suma(() => true), extra: suma((x) => x.extra), nocturnas: suma((x) => x.noc), dominicales: suma((x) => x.dom),
  }
}

// Junta varias quincenas (vista de mes).
export function juntar(estimaciones) {
  if (estimaciones.length === 1) return estimaciones[0]
  const mas = (x, y) => ({ min: x.min + y.min, max: x.max + y.max })
  return estimaciones.reduce((a, b) => ({
    quincenas: [...a.quincenas, ...b.quincenas], desde: a.desde, hasta: b.hasta, turnos: [...a.turnos, ...b.turnos],
    filas: TIPOS.flatMap(([k]) => {
      const x = a.filas.find((f) => f.clave === k), y = b.filas.find((f) => f.clave === k)
      return x && y ? [{ ...x, min: x.min + y.min, factores: [...new Set([...x.factores, ...y.factores])].sort((m, n) => m - n), valor: mas(x.valor, y.valor) }] : x || y ? [x || y] : []
    }),
    conceptos: a.conceptos.map((c, i) => {
      const d = b.conceptos[i], origenes = [c.origen, d.origen]
      return { ...c, valor: c.valor + d.valor, origen: ['ajustado', 'configuracion', 'sin_configurar'].find((o) => origenes.includes(o)) ?? 'no_aplica' }
    }),
    pago: Object.fromEntries(PAGO.map((k) => [k, mas(a.pago[k], b.pago[k])])),
    porDefinir: [...a.porDefinir, ...b.porDefinir], tot: totales([...a.turnos, ...b.turnos]),
    avisos: [...a.avisos, ...b.avisos.filter((x) => !a.avisos.some((y) => y.texto === x.texto && y.dia === x.dia))], faltan: a.faltan,
  }))
}

// ---------- Avisos (nunca cambian el pago) ----------
const CASI = 3
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`
export function avisosDe(datos, turnos, { desde, hasta }) {
  const out = []
  for (const t of turnos.filter((x) => x.dia >= desde && x.dia <= hasta)) {
    const aviso = (tipo, texto) => out.push({ tipo, dia: t.dia, texto })
    if (t.estado === 'incompleto') { aviso('incompleto', t.entrada == null ? 'Falta la entrada.' : t.salida == null ? 'Falta la salida.' : 'No hay un turno configurado para estas marcas.'); continue }
    if (t.estado !== 'completo') continue
    const falta = 60 - ((t.despues + 60 - (vigente(datos.parametros, 'minutos_hora_adicional', t.dia) ?? 45)) % 60)
    if (t.despues > 0 && falta <= CASI) aviso('casi', `Le ${falta === 1 ? 'faltó' : 'faltaron'} ${plural(falta, 'minuto', 'minutos')} para ganar otra hora.`)
    if (t.tarde) aviso('tarde', `Llegó ${plural(t.tarde, 'minuto', 'minutos')} después del inicio del turno.`)
    if (t.antes) aviso('antes', `Salió ${plural(t.antes, 'minuto', 'minutos')} antes del fin del turno.`)
    if (!t.manual && t.lejos > LEJOS) aviso('revisar', 'El turno sugerido queda lejos de la hora de entrada. Revíselo.')
    if (t.unido) aviso('unido', 'Tenía varias marcas en el mismo turno: se contó una sola vez.')
  }
  const semanas = {}
  for (const t of turnos) for (const x of t.tramos) if (x.extra) { const l = lunesDe(t.dia); semanas[l] = (semanas[l] || 0) + x.min }
  for (const [lunes, min] of Object.entries(semanas)) {
    const tope = vigente(datos.parametros, 'extras_semana', lunes)
    if (tope != null && min > tope * 60 && lunes <= hasta && sumarDias(lunes, 6) >= desde) out.push({ tipo: 'semana', dia: lunes, texto: `La semana suma ${(min / 60).toLocaleString('es-CO', { maximumFractionDigits: 1 })} horas extra: pasa de ${tope}. El pago no se reduce.` })
  }
  const salario = vigente(datos.parametros, 'salario_mensual', desde), { smmlv } = minimoDe(Number(desde.slice(0, 4)))
  if (salario && salario < smmlv) out.push({ tipo: 'salario', dia: desde, texto: `El salario configurado es menor que el mínimo de ${desde.slice(0, 4)}. Actualícelo en Configuración si ya le subieron el sueldo.` })
  return out
}

// ---------- Comparar con la colilla ----------
// Conceptos comparables de una estimación: [{ clave, nombre, estimado }].
export function lineasComparables(e) {
  return [
    { clave: 'salario', nombre: 'Salario', estimado: e.pago.salario }, { clave: 'transporte', nombre: 'Auxilio de transporte', estimado: e.pago.transporte },
    ...TIPOS.filter(([k]) => k !== 'ord_diu').map(([k, nombre]) => ({ clave: k, nombre, estimado: e.filas.find((f) => f.clave === k)?.valor ?? { min: 0, max: 0 } })),
    ...e.conceptos.map((c) => ({ clave: c.clave, nombre: c.nombre, estimado: { min: c.valor, max: c.valor }, resta: c.tipo === 'descuento' })),
    { clave: 'salud', nombre: 'Salud', estimado: e.pago.salud, resta: true }, { clave: 'pension', nombre: 'Pensión', estimado: e.pago.pension, resta: true },
    { clave: 'neto', nombre: 'Neto pagado', estimado: e.pago.neto },
  ]
}
// Pagado menos estimado. Dentro del rango estimado la diferencia es cero; null si no se ha escrito lo pagado.
export const diferencia = (pagado, { min, max }) => (pagado == null || pagado === '' ? null : pagado < min ? pagado - min : pagado > max ? pagado - max : 0)

// Minutos por categoría de la ley, para revisar una colilla con laboral.js. Las colillas traen las horas ley como extras.
export function horasParaColilla(e) {
  const min = (...ks) => e.filas.filter((f) => ks.includes(f.clave)).reduce((a, f) => a + f.min, 0)
  return {
    ord_noc: min('ord_noc'), ord_dom_diu: min('dom_diu_con', 'dom_diu_sin', 'dom_diu_duda'), ord_dom_noc: min('dom_noc_con', 'dom_noc_sin', 'dom_noc_duda'),
    extra_diu: min('extra_diu', 'ley_diu'), extra_noc: min('extra_noc', 'ley_noc'), extra_dom_diu: min('extra_dom_diu'), extra_dom_noc: min('extra_dom_noc'),
  }
}
