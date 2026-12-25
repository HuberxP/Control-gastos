// Cálculos del horario planeado. Un día: { fecha, libre, entrada: 'HH:MM', salida: 'HH:MM' }.
// Si la salida es más temprano que la entrada, el turno termina al día siguiente.
import { diaIso } from './laboral.js'

export const sumarDias = (f, n) => new Date(Date.parse(f + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
export const lunesDe = (f) => sumarDias(f, 1 - diaIso(f))
export const semanaDe = (f) => Array.from({ length: 7 }, (_, i) => sumarDias(lunesDe(f), i))

const aMin = (h) => { const [a, b] = h.split(':').map(Number); return a * 60 + b }
export const cruzaMedianoche = (d) => !d.libre && aMin(d.salida) <= aMin(d.entrada)
export const minutosTurno = (d) => (!d || d.libre ? 0 : (aMin(d.salida) - aMin(d.entrada) + 1440) % 1440 || 1440)

// Pasa los días de una semana a otra que empieza `dias` después.
export const moverHorario = (filas, dias) => filas.map((d) => ({ ...d, fecha: sumarDias(d.fecha, dias) }))

// Turno que está en curso o el siguiente que empieza, a partir de `ahora` ('AAAA-MM-DD', 'HH:MM').
export function proximoTurno(filas, hoy, hora) {
  const ahora = Date.parse(`${hoy}T${hora}:00Z`)
  return filas
    .filter((d) => !d.libre)
    .map((d) => { const ini = Date.parse(`${d.fecha}T${d.entrada.slice(0, 5)}:00Z`); return { ...d, ini, fin: ini + minutosTurno(d) * 60000 } })
    .sort((a, b) => a.ini - b.ini)
    .find((d) => d.fin > ahora) ?? null
}

// Primer día de descanso desde hoy (incluido).
export const proximoDescanso = (filas, hoy) =>
  filas.filter((d) => d.libre && d.fecha >= hoy).sort((a, b) => a.fecha.localeCompare(b.fecha))[0] ?? null

// Arma la semana a partir de bloques [{ dias: [fechas], entrada, salida }]. Devuelve solo los días que hay que guardar:
// los de los bloques y, si `descansar`, los que quedan vacíos. Un día ya guardado que no está en un bloque no se toca.
export function armarSemana(semana, bloques, guardados, descansar) {
  return semana.flatMap((fecha) => {
    const b = bloques.find((x) => x.dias.includes(fecha))
    if (b) return [{ fecha, libre: false, entrada: b.entrada, salida: b.salida }]
    return descansar && !guardados.some((d) => d.fecha === fecha) ? [{ fecha, libre: true, entrada: null, salida: null }] : []
  })
}

export const hora12 = (h) => { const [a, m] = h.split(':').map(Number); return `${((a + 11) % 12) + 1}:${String(m).padStart(2, '0')}\u00a0${a < 12 ? 'a.\u00a0m.' : 'p.\u00a0m.'}` }

// Un turno de más de 14 h casi siempre es un AM/PM equivocado (10 p. m. a 6 p. m. en vez de 6 a. m.).
export const TURNO_LARGO = 14 * 60
const cambiarAmPm = (h) => { const m = (aMin(h) + 720) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
export const turnoSospechoso = (d) => minutosTurno(d) > TURNO_LARGO

// Correcciones posibles: la misma hora con el otro AM/PM en la salida o en la entrada, si así dura hasta 14 h.
export const corregirTurno = (d) => (turnoSospechoso(d) ? [
  { campo: 'salida', entrada: d.entrada, salida: cambiarAmPm(d.salida) },
  { campo: 'entrada', entrada: cambiarAmPm(d.entrada), salida: d.salida },
].filter((x) => x.entrada !== x.salida && minutosTurno(x) <= TURNO_LARGO) : [])
