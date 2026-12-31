// Ley laboral de Colombia, fechas en hora local, festivos y quincenas (ESX).
// El pago de la quincena se calcula en nomina.js con los valores de Configuración;
// las cifras de ley de este archivo sirven para revisar una colilla contra la ley.
//
// Fuentes (verificadas el 22 dic 2026):
// - Ley 2101 de 2021 (reducción de jornada) y Ley 2466 de 2025 (reforma laboral):
//   jornada 46 h → 44 h (15 jul 2025) → 42 h (15 jul 2026); recargo dominical/festivo 75 % → 80 % (1 jul 2025)
//   → 90 % (1 jul 2026) → 100 % (1 jul 2027); trabajo nocturno desde las 7:00 p. m. (25 dic 2025), recargo 35 %.
// - Código Sustantivo del Trabajo art. 168: hora extra diurna 25 %, nocturna 75 % (sin cambios en la reforma).
// - Salario mínimo 2026: $1.750.905 y auxilio de transporte $249.095 (decreto de diciembre de 2025).
//   2027: $1.927.746 y $294.254 (decretos de diciembre de 2026, verificado el 31 dic 2026).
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
  2027: { smmlv: 1927746, auxilio: 294254 },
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
export const sumarDias = (fecha, n) => { const d = new Date(fecha + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d) }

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
export const quincenaDe = (fecha) => ({ ym: fecha.slice(0, 7), tipo: Number(fecha.slice(8)) <= 15 ? 'q1' : 'q2' })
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

// ---------- Tipos de hora según la ley ----------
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

export const horas = (min) => {
  const h = Math.floor(min / 60), m = Math.round(min % 60)
  return m ? `${h} h ${pad(m)} min` : `${h} h`
}
