// Reglas laborales de Colombia y cálculo de horas de la jornada (ESX).
// Todo el cálculo es determinístico y se hace aquí; la IA solo explica resultados.
// Cada regla tiene fecha de vigencia, así un turno se calcula con la regla que aplicaba ese día.
//
// Fuentes (verificadas el 22 dic 2026):
// - Ley 2101 de 2021 (reducción de jornada) y Ley 2466 de 2025 (reforma laboral):
//   jornada 46 h → 44 h (15 jul 2025) → 42 h (15 jul 2026); recargo dominical/festivo 75 % → 80 % (1 jul 2025)
//   → 90 % (1 jul 2026) → 100 % (1 jul 2027); trabajo nocturno desde las 7:00 p. m. (25 dic 2025), recargo 35 %.
// - Código Sustantivo del Trabajo art. 168: hora extra diurna 25 %, nocturna 75 % (sin cambios en la reforma).
// - Salario mínimo 2026: $1.750.905 y auxilio de transporte $249.095 (decreto de diciembre de 2025).
// Si una cifra cambia, se actualiza solo en esta tabla.

const TRAMOS = {
  jornadaMax: [['2023-07-15', 47], ['2024-07-15', 46], ['2025-07-15', 44], ['2026-07-15', 42]], // antes: 48
  dominical: [['2025-07-01', 80], ['2026-07-01', 90], ['2027-07-01', 100]], // antes: 75
  inicioNocturno: [['2025-12-25', 19]], // antes: 21 (9:00 p. m.)
}
const BASE = { jornadaMax: 48, dominical: 75, inicioNocturno: 21 }
const vigente = (clave, fecha) => {
  let v = BASE[clave]
  for (const [desde, valor] of TRAMOS[clave]) if (fecha >= desde) v = valor
  return v
}
export const jornadaMaxima = (fecha) => vigente('jornadaMax', fecha)
export const recargoDominical = (fecha) => vigente('dominical', fecha)
export const inicioNocturno = (fecha) => vigente('inicioNocturno', fecha)
export const FIN_NOCTURNO = 6
export const RECARGO_NOCTURNO = 35
export const EXTRA_DIURNA = 25
export const EXTRA_NOCTURNA = 75
export const APORTE_SALUD = 4 // % a cargo del trabajador
export const APORTE_PENSION = 4

export const MINIMOS = {
  2025: { smmlv: 1423500, auxilio: 200000 },
  2026: { smmlv: 1750905, auxilio: 249095 },
}
export const minimoDe = (anio) => MINIMOS[anio] || MINIMOS[Math.max(...Object.keys(MINIMOS).map(Number))]

// ---------- Fechas en hora de Colombia (UTC-5, sin horario de verano) ----------
const OFFSET = 5 * 3600e3
const pad = (n) => String(n).padStart(2, '0')
const iso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
export const aLocal = (ts) => new Date(new Date(ts).getTime() - OFFSET) // usar getters UTC
export const fechaLocal = (ts) => iso(aLocal(ts))
export const horaLocal = (ts) => { const d = aLocal(ts); return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` }
// "2026-12-01" + "07:30" (hora Colombia) → ISO UTC
export const desdeLocal = (fecha, hora) => new Date(`${fecha}T${hora}:00-05:00`).toISOString()
export const diaIso = (fecha) => { const d = new Date(fecha + 'T12:00:00Z').getUTCDay(); return d === 0 ? 7 : d } // 1 lunes … 7 domingo
const sumarDias = (fecha, n) => { const d = new Date(fecha + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d) }

// ---------- Festivos de Colombia (Ley 51 de 1983, "Ley Emiliani") ----------
function pascua(anio) { // algoritmo de Meeus/Jones/Butcher
  const a = anio % 19, b = Math.floor(anio / 100), c = anio % 100, d = Math.floor(b / 4), e = b % 4
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1
  return `${anio}-${pad(mes)}-${pad(dia)}`
}
const alLunes = (fecha) => { const d = diaIso(fecha); return d === 1 ? fecha : sumarDias(fecha, 8 - d) }
const cacheFestivos = {}
export function festivos(anio) {
  if (cacheFestivos[anio]) return cacheFestivos[anio]
  const p = pascua(anio)
  const fijos = ['01-01', '05-01', '07-20', '08-07', '12-08', '12-25'].map((x) => `${anio}-${x}`)
  const trasladables = ['01-06', '03-19', '06-29', '08-15', '10-12', '11-01', '11-11'].map((x) => alLunes(`${anio}-${x}`))
  const religiosos = [sumarDias(p, -3), sumarDias(p, -2), sumarDias(p, 43), sumarDias(p, 64), sumarDias(p, 71)]
  // Festivos especiales por ley para un año puntual (Deloitte, 1 jul 2026: el 9 de julio se traslada al 13 de julio de 2026).
  const especiales = { 2026: ['2026-07-13'] }[anio] || []
  return (cacheFestivos[anio] = new Set([...fijos, ...trasladables, ...religiosos, ...especiales]))
}
export const esFestivo = (fecha) => festivos(Number(fecha.slice(0, 4))).has(fecha)
export const esDominicalOFestivo = (fecha) => diaIso(fecha) === 7 || esFestivo(fecha)

// ---------- Periodos ----------
// tipo: 'q1' (1-15), 'q2' (16-fin), 'mes'
export function rangoPeriodo(ym, tipo) {
  const [a, m] = ym.split('-').map(Number)
  const fin = iso(new Date(Date.UTC(a, m, 0)))
  if (tipo === 'q1') return { desde: `${ym}-01`, hasta: `${ym}-15` }
  if (tipo === 'q2') return { desde: `${ym}-16`, hasta: fin }
  return { desde: `${ym}-01`, hasta: fin }
}

// ---------- Desfase de pago ----------
// Muchas empresas pagan las horas extra y recargos de una quincena en la colilla de la quincena siguiente.
// desfase = cuántas quincenas después se pagan (0 = en la misma quincena).
const quincenaDe = (fecha) => ({ ym: fecha.slice(0, 7), tipo: Number(fecha.slice(8)) <= 15 ? 'q1' : 'q2' })
export function moverQuincena({ ym, tipo }, n) {
  let [a, m] = ym.split('-').map(Number), q = tipo === 'q1' ? 0 : 1
  let idx = (a * 12 + (m - 1)) * 2 + q + n
  q = ((idx % 2) + 2) % 2; idx = (idx - q) / 2
  a = Math.floor(idx / 12); m = idx - a * 12 + 1
  return { ym: `${a}-${pad(m)}`, tipo: q ? 'q2' : 'q1' }
}
// Fecha de la colilla en que se pagan las horas de una quincena (fin de la quincena de pago).
export const fechaPago = (quincena, desfase = 1) => rangoPeriodo(moverQuincena(quincena, desfase).ym, moverQuincena(quincena, desfase).tipo).hasta
// Quincena cuyas horas paga una colilla con esa fecha.
export const quincenaPagada = (fechaColilla, desfase = 1) => moverQuincena(quincenaDe(fechaColilla), -desfase)
export const nombreQuincena = ({ ym, tipo }) => {
  const mes = new Date(`${ym}-15T12:00:00Z`).toLocaleDateString('es-CO', { month: 'long', timeZone: 'UTC' })
  return `${tipo === 'q1' ? '1ª' : '2ª'} quincena de ${mes}`
}

// ---------- Cálculo ----------
export const CATEGORIAS = [
  ['ord_diu', 'Ordinaria diurna'], ['ord_noc', 'Recargo nocturno'],
  ['ord_dom_diu', 'Dominical/festiva diurna'], ['ord_dom_noc', 'Dominical/festiva nocturna'],
  ['extra_diu', 'Extra diurna'], ['extra_noc', 'Extra nocturna'],
  ['extra_dom_diu', 'Extra dominical/festiva diurna'], ['extra_dom_noc', 'Extra dominical/festiva nocturna'],
]
// Porcentaje que se paga ADEMÁS del salario por cada hora de la categoría.
// Las horas ordinarias ya están pagadas en el salario: solo se suma el recargo (ej. nocturna 35 %).
// Las horas extra no están en el salario: se pagan completas más su recargo (ej. extra diurna 125 %,
// extra diurna festiva 100 + 25 + 90 = 215 %). Así liquidan las nóminas en Colombia.
export function porcentaje(cat, fecha) {
  const D = recargoDominical(fecha)
  return { ord_diu: 0, ord_noc: RECARGO_NOCTURNO, ord_dom_diu: D, ord_dom_noc: D + RECARGO_NOCTURNO,
    extra_diu: 100 + EXTRA_DIURNA, extra_noc: 100 + EXTRA_NOCTURNA, extra_dom_diu: 100 + EXTRA_DIURNA + D, extra_dom_noc: 100 + EXTRA_NOCTURNA + D,
    // Dominical/festiva con la hora completa (algunas nóminas la liquidan así, ej. "190 %" y "220 %").
    dom_diu_completo: 100 + D, dom_noc_completo: 100 + D + RECARGO_NOCTURNO }[cat]
}

export const configPorDefecto = { salario_base: 0, jornada_semanal: null, dias_laborales: [1, 2, 3, 4, 5, 6], pausa_min: 0, auxilio_transporte: true, desfase_pago: 1, reglas_pago: {} }

// ---------- Reglas de pago de la empresa ----------
// Cada empresa puede liquidar distinto a la ley (ej. recargo nocturno dominical al 120 % en vez de 125 %).
// Lo que el usuario no cambie usa la ley vigente en cada fecha. Solo afecta el PAGO ESTIMADO;
// la comparación de colilla siempre compara contra la ley.
export const REGLAS_DEFECTO = { porcentajes: {}, divisor_hora: null, salud: APORTE_SALUD, pension: APORTE_PENSION, conceptos: [], domingo_completo: false, dia_inicio: false, horas_dia: null }
// Categorías cuyo porcentaje se puede ajustar: las de la ley más la hora dominical completa (domingo pagado aparte del salario).
export const CATS_AJUSTABLES = ['ord_noc', 'ord_dom_diu', 'ord_dom_noc', 'extra_diu', 'extra_noc', 'extra_dom_diu', 'extra_dom_noc', 'dom_diu_completo', 'dom_noc_completo']
const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v))
export function reglasDe(config) {
  const r = { ...REGLAS_DEFECTO, ...(config?.reglas_pago || {}) }
  const porcentajes = {}
  for (const [k, v] of Object.entries(r.porcentajes || {})) if (num(v) != null && CATS_AJUSTABLES.includes(k)) porcentajes[k] = num(v)
  return {
    porcentajes,
    divisor_hora: num(r.divisor_hora) > 0 ? num(r.divisor_hora) : null,
    salud: num(r.salud) ?? APORTE_SALUD,
    pension: num(r.pension) ?? APORTE_PENSION,
    conceptos: (Array.isArray(r.conceptos) ? r.conceptos : []).filter((c) => c && num(c.valor) > 0),
    // Domingos (no festivos) con la hora completa: 100 % + recargo (ej. 190 % y 220 %), en vez de solo el recargo.
    domingo_completo: !!r.domingo_completo,
    // El turno cuenta como del día en que empieza: un turno de sábado que termina el domingo no lleva recargo dominical.
    dia_inicio: !!r.dia_inicio,
    // Horas ordinarias por día según la empresa (ej. turnos de 8 h); vacío = jornada semanal ÷ días laborales.
    horas_dia: num(r.horas_dia) > 0 && num(r.horas_dia) <= 12 ? num(r.horas_dia) : null,
  }
}
// Porcentaje con el que la empresa paga la categoría: el configurado o, si no hay, el de ley.
export const porcentajeEmpresa = (cat, fecha, reglas) => reglas?.porcentajes?.[cat] ?? porcentaje(cat, fecha)
// Cuántas reglas difieren de la ley (para avisar en pantalla).
export const cambiosDeLey = (config) => {
  const r = reglasDe(config)
  return Object.keys(r.porcentajes).length + (r.divisor_hora ? 1 : 0) + (r.salud !== APORTE_SALUD ? 1 : 0) + (r.pension !== APORTE_PENSION ? 1 : 0) + r.conceptos.length + (r.domingo_completo ? 1 : 0) + (r.dia_inicio ? 1 : 0) + (r.horas_dia ? 1 : 0)
}
// Bonos y descuentos fijos que caen en las colillas indicadas ({ym, tipo}).
export function conceptosEnColillas(reglas, colillas) {
  const out = []
  for (const c of reglas.conceptos) {
    const veces = colillas.filter((q) => !c.cuando || c.cuando === 'cada' || c.cuando === q.tipo).length
    if (veces) out.push({ nombre: c.nombre || (c.tipo === 'descuento' ? 'Descuento' : 'Bonificación'), tipo: c.tipo === 'descuento' ? 'descuento' : 'ingreso', salarial: !!c.salarial && c.tipo !== 'descuento', valor: Math.round(num(c.valor) * veces) })
  }
  return out
}
export const jornadaSemanal = (config, fecha) => Math.min(Number(config.jornada_semanal) || Infinity, jornadaMaxima(fecha))
// Horas ordinarias por día laboral = jornada semanal / número de días laborales.
export const horasDiarias = (config, fecha) => reglasDe(config).horas_dia || jornadaSemanal(config, fecha) / (config.dias_laborales?.length || 6)
// Valor de la hora ordinaria = salario / (jornada semanal × 5). Ej.: 42 h → divisor 210 (práctica del Ministerio del Trabajo).
export const divisorHora = (config, fecha) => reglasDe(config).divisor_hora || jornadaSemanal(config, fecha) * 5
export const valorHora = (config, fecha) => (Number(config.salario_base) || 0) / divisorHora(config, fecha)

// Calcula un turno minuto a minuto. Devuelve minutos por categoría, valor adicional y marcas.
export function calcularTurno(turno, config, ahora = Date.now(), redondear = true) {
  const ini = new Date(turno.entrada).getTime()
  const finReal = turno.salida ? new Date(turno.salida).getTime() : ahora
  const total = Math.max(0, Math.round((finReal - ini) / 60000))
  const dia = fechaLocal(turno.entrada)
  const pausa = total >= 240 ? Math.min(config.pausa_min || 0, total) : 0
  const inicioPausa = Math.floor((total - pausa) / 2) // la pausa se descuenta a mitad del turno
  // Redondeo a horas completas hacia abajo: 12 h 10 min cuenta como 12 h (los minutos sobrantes no se cuentan).
  const limite = redondear ? Math.floor((total - pausa) / 60) * 60 : total - pausa
  const topeOrd = config.dias_laborales?.includes(diaIso(dia)) ? Math.round(horasDiarias(config, dia) * 60) : 0
  const min = Object.fromEntries(CATEGORIAS.map(([k]) => [k, 0]))
  const valorCat = Object.fromEntries(CATEGORIAS.map(([k]) => [k, 0]))
  const reglas = reglasDe(config)
  let valor = 0, trabajados = 0
  for (let i = 0; i < total; i++) {
    if (i >= inicioPausa && i < inicioPausa + pausa) continue
    if (trabajados >= limite) break
    const t = aLocal(ini + i * 60000)
    const f = iso(t), h = t.getUTCHours()
    const noc = h >= inicioNocturno(f) || h < FIN_NOCTURNO
    const fDia = reglas.dia_inicio ? dia : f
    const dom = esDominicalOFestivo(fDia)
    const cat = (trabajados >= topeOrd ? 'extra' : 'ord') + (dom ? '_dom' : '') + (noc ? '_noc' : '_diu')
    min[cat]++
    // Domingo (no festivo) con hora completa: las horas ordinarias dominicales se pagan 100 % + recargo.
    const catPago = reglas.domingo_completo && cat.startsWith('ord_dom') && diaIso(fDia) === 7 && !esFestivo(fDia) ? (noc ? 'dom_noc_completo' : 'dom_diu_completo') : cat
    const v = (valorHora(config, f) / 60) * (porcentajeEmpresa(catPago, fDia, reglas) / 100)
    valor += v; valorCat[cat] += v
    trabajados++
  }
  const extra = min.extra_diu + min.extra_noc + min.extra_dom_diu + min.extra_dom_noc
  const nocturnas = min.ord_noc + min.ord_dom_noc + min.extra_noc + min.extra_dom_noc
  const dominicales = min.ord_dom_diu + min.ord_dom_noc + min.extra_dom_diu + min.extra_dom_noc
  return { dia, trabajados, real: total - pausa, pausa, extra, nocturnas, dominicales, min, valorCat, valor, abierto: !turno.salida, festivo: esFestivo(dia), domingo: diaIso(dia) === 7 }
}

// Resumen de un periodo: totales, horas por semana y pago estimado.
export function resumenPeriodo(turnos, config, { desde, hasta, tipo }, ahora = Date.now()) {
  const filas = turnos
    .filter((t) => { const f = fechaLocal(t.entrada); return f >= desde && f <= hasta })
    .map((t) => ({ turno: t, ...calcularTurno(t, config, ahora) }))
  const tot = { trabajados: 0, extra: 0, nocturnas: 0, dominicales: 0, valor: 0, min: Object.fromEntries(CATEGORIAS.map(([k]) => [k, 0])), valorCat: Object.fromEntries(CATEGORIAS.map(([k]) => [k, 0])) }
  const semanas = {}
  for (const r of filas) {
    for (const k of ['trabajados', 'extra', 'nocturnas', 'dominicales', 'valor']) tot[k] += r[k]
    for (const [k] of CATEGORIAS) { tot.min[k] += r.min[k]; tot.valorCat[k] += r.valorCat[k] }
    const lunes = sumarDias(r.dia, 1 - diaIso(r.dia))
    semanas[lunes] = (semanas[lunes] || 0) + r.trabajados
  }
  const anio = Number(desde.slice(0, 4))
  const { smmlv, auxilio } = minimoDe(anio)
  const fraccion = tipo === 'mes' ? 1 : 0.5
  const salario = (Number(config.salario_base) || 0) * fraccion
  const recargos = Math.round(tot.valor)
  const conAuxilio = config.auxilio_transporte && Number(config.salario_base) > 0 && Number(config.salario_base) <= 2 * smmlv
  const aux = conAuxilio ? Math.round(auxilio * fraccion) : 0
  // Colillas donde se pagan estas horas (según el desfase) y bonos o descuentos fijos que caen en ellas.
  const reglas = reglasDe(config)
  const quincenas = tipo === 'mes' ? [{ ym: desde.slice(0, 7), tipo: 'q1' }, { ym: desde.slice(0, 7), tipo: 'q2' }] : [{ ym: desde.slice(0, 7), tipo }]
  const colillas = quincenas.map((q) => moverQuincena(q, Number(config.desfase_pago ?? 1)))
  const conceptos = conceptosEnColillas(reglas, colillas)
  const ingresos = conceptos.filter((c) => c.tipo === 'ingreso').reduce((a, c) => a + c.valor, 0)
  const ingresosSalariales = conceptos.filter((c) => c.salarial).reduce((a, c) => a + c.valor, 0)
  const descuentos = conceptos.filter((c) => c.tipo === 'descuento').reduce((a, c) => a + c.valor, 0)
  const base = salario + recargos + ingresosSalariales // el auxilio y los bonos no salariales no entran en la base de aportes
  const salud = Math.round(base * reglas.salud / 100), pension = Math.round(base * reglas.pension / 100)
  const pago = { salario: Math.round(salario), recargos, auxilio: aux, conceptos, devengado: Math.round(salario) + recargos + aux + ingresos, salud, pension, descuentos,
    pctSalud: reglas.salud, pctPension: reglas.pension, colillas: colillas.map((q) => fechaPago(q, 0)) }
  pago.neto = pago.devengado - salud - pension - descuentos
  const alertas = []
  if (config.salario_base > 0 && config.salario_base < smmlv) alertas.push(`El salario base es menor que el mínimo legal de ${anio} ($${smmlv.toLocaleString('es-CO')}). Si su jornada es completa, revíselo.`)
  const maxSem = jornadaMaxima(hasta)
  for (const [lunes, m] of Object.entries(semanas)) if (m / 60 > maxSem + 12) alertas.push(`La semana del ${new Date(lunes + 'T12:00:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })} suma ${(m / 60).toFixed(1)} h: supera la jornada máxima más 12 h extra permitidas.`)
  const dias = new Set(filas.filter((r) => r.trabajados > 0).map((r) => r.dia)).size
  return { dias, filas: filas.sort((a, b) => (a.turno.entrada < b.turno.entrada ? 1 : -1)), tot, semanas, pago, alertas, smmlv, auxilioLegal: auxilio }
}

export const horas = (min) => {
  const h = Math.floor(min / 60), m = Math.round(min % 60)
  return m ? `${h} h ${pad(m)} min` : `${h} h`
}
