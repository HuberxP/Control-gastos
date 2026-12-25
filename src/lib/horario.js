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
