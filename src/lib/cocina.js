// Reglas para cocinar: pasos hechos, historial de lo preparado y tiempo antes del turno.
// Lo usan la app y la skill de Alexa. Sin red ni navegador: se prueba con Node.
import { clave } from './mercado.js'
import { proximoTurno } from './horario.js'

export const MARGEN_MIN = 45 // para comer, organizarse y salir
const HORIZONTE_MIN = 12 * 60 // un turno más lejano no limita lo que se cocina ahora

// Marca o desmarca un paso (desde 1). `paso` es por dónde va: el primero sin hacer después del que se tocó.
export function marcarPaso(receta, n, hecho = true) {
  const hechos = [...new Set([...(receta.hechos || []).filter((x) => x !== n), ...(hecho ? [n] : [])])].sort((a, b) => a - b)
  const total = receta.datos.pasos.length
  let paso = n
  while (paso < total && hechos.includes(paso)) paso++
  return { hechos, paso }
}

// Hace cuántos días se preparó (0 = hoy) o null si no está en el historial. Compara por nombre: la IA puede repetir una receta con otro id.
export function preparadaHace(nombre, preparadas, hoy) {
  const fechas = preparadas.filter((p) => clave(p.nombre) === clave(nombre)).map((p) => p.fecha).sort()
  return fechas.length ? Math.max(0, Math.round((Date.parse(hoy) - Date.parse(fechas.at(-1))) / 864e5)) : null
}
export const haceDias = (n) => (n === 0 ? 'hoy' : n === 1 ? 'ayer' : `hace ${n} días`)

// Minutos hasta la próxima entrada: { libres, entrada: 'HH:MM' }. null si no hay turno en las próximas 12 horas o ya está en uno.
// `filas` es el horario desde ayer hasta mañana, por los turnos que cruzan la medianoche.
export function antesDelTurno(filas, hoy, hora) {
  const t = proximoTurno(filas, hoy, hora)
  const libres = t ? Math.round((t.ini - Date.parse(`${hoy}T${hora}:00Z`)) / 60000) : 0
  return libres > 0 && libres <= HORIZONTE_MIN ? { libres, entrada: t.entrada.slice(0, 5) } : null
}
// true, false, o null si no se puede saber (sin turno cercano o receta sin duración).
export const alcanzaTiempo = (minutos, turno) => (turno && minutos ? Number(minutos) + MARGEN_MIN <= turno.libres : null)

export const duracion = (min) => {
  const h = Math.floor(min / 60), m = min % 60
  return [h && `${h} ${h === 1 ? 'hora' : 'horas'}`, m && `${m} ${m === 1 ? 'minuto' : 'minutos'}`].filter(Boolean).join(' y ') || '0 minutos'
}

// Sin tú ni usted, para que sirvan en cualquier tono. r = minutos de la receta, l = tiempo libre, ambos ya escritos.
// La receta dura más que el tiempo libre.
export const FRASES_SIN_TIEMPO = [
  (r, l) => `¿${r} de cocina con ${l} libres? Claro, y de postre un viaje en el tiempo.`,
  (r, l) => `Quedan ${l} y esto pide ${r}. El arroz crudo también tiene su encanto, dicen.`,
  (r) => `Perfecto: ${r} de receta y llegar tarde de sobremesa.`,
  (r, l) => `Con ${l} alcanza para leer la receta, admirarla y salir corriendo.`,
  (r) => `${r}. El jefe seguro acepta un plato como excusa.`,
  (r, l) => `La matemática es cruel: ${l} libres, ${r} de receta. Gana el pan con queso.`,
  (r) => `Gran idea, si el turno empezara mañana. Son ${r}.`,
  (r, l) => `En ${l} se cocina esto solo en los programas de televisión, y con tres ayudantes.`,
  (r) => `${r} al fuego y el reloj muerto de la risa.`,
  (r, l) => `Optimismo del bueno: meter ${r} en ${l}. Ni la olla a presión se atreve.`,
  (r) => `Esta receta queda deliciosa... para quien no tenga que marcar entrada. Son ${r}.`,
  (r, l) => `Faltan ${l} para entrar. Esta la termina de cocinar el vecino.`,
]
// La receta cabe, pero no deja los 45 minutos para comer y salir.
export const FRASES_JUSTO = [
  (r, l) => `${r} de cocina y ${l} libres. Alcanza para cocinar, pero comer queda para otra vida.`,
  (r) => `Son ${r}. Se puede, si el plan es almorzar corriendo detrás del bus.`,
  (r, l) => `Con ${l} queda lista y servida. Probarla ya es otro asunto.`,
  (r) => `${r} de receta, cero para masticar. Un plan redondo.`,
  (r, l) => `En ${l} sale, sí. Y la loza que la lave el espíritu santo.`,
  (r) => `${r}: tiempo justo para olerla y salir a trabajar con hambre.`,
]
// `n` cambia la frase. Sin él rota con el minuto, así no hay que recordar cuál se dijo antes.
export const fraseSinTiempo = (minutos, turno, n = Math.floor(Date.now() / 60000)) => {
  const frases = Number(minutos) > turno.libres ? FRASES_SIN_TIEMPO : FRASES_JUSTO
  return frases[n % frases.length](duracion(Math.round(Number(minutos))), duracion(turno.libres))
}
