// Predicción de turnos según el ciclo de fines de semana: descanso → 12 h de día → 12 h de noche → descanso.
// Una semana del ciclo va de sábado a viernes: el fin de semana (sábado, domingo y lunes) define su tipo
// y los días de martes a viernes tienen el turno que acompaña a ese fin de semana.
// Trabaja solo con las filas del horario ({ fecha, libre, entrada, salida }); no guarda nada.
import { diaIso } from './laboral.js'
import { cruzaMedianoche, minutosTurno, sumarDias, turnoSospechoso } from './horario.js'

export const CICLO = ['descanso', 'dia', 'noche']
export const HISTORIA = 84 // días hacia atrás que conviene leer para reconocer el ciclo

const HABITUAL = { // [fin de semana, martes a viernes]
  descanso: [null, ['14:00', '22:00']],
  dia: [['06:00', '18:00'], ['06:00', '14:00']],
  noche: [['18:00', '06:00'], ['22:00', '06:00']],
}
const esFinde = (f) => [6, 7, 1].includes(diaIso(f))
export const sabadoDe = (f) => sumarDias(f, -((diaIso(f) + 1) % 7))
const dia = (fecha, horas) => ({ fecha, libre: !horas, entrada: horas?.[0] ?? null, salida: horas?.[1] ?? null })
const claveDe = (d) => (d.libre ? 'libre' : `${d.entrada.slice(0, 5)}-${d.salida.slice(0, 5)}`)

const tipoDia = (d) => {
  if (d.libre) return 'descanso'
  if (minutosTurno(d) < 600 || turnoSospechoso(d)) return null
  return cruzaMedianoche(d) ? 'noche' : 'dia'
}

// Tipo de cada fin de semana registrado { sábado: tipo }. Cuenta si al menos dos de sus tres días coinciden.
export function findesConocidos(filas) {
  const votos = {}
  for (const d of filas.filter((x) => esFinde(x.fecha))) (votos[sabadoDe(d.fecha)] ??= []).push(tipoDia(d))
  return Object.fromEntries(Object.entries(votos)
    .map(([s, v]) => [s, CICLO.find((t) => v.filter((x) => x === t).length >= 2)])
    .filter(([, t]) => t))
}

// Tipo del fin de semana que empieza ese sábado: el registrado o el que sigue desde el registrado más cercano hacia atrás.
export function tipoFinde(conocidos, sabado) {
  const fechas = Object.keys(conocidos).sort()
  const ancla = fechas.filter((s) => s <= sabado).at(-1) ?? fechas[0]
  if (!ancla) return null
  const semanas = Math.round((Date.parse(sabado) - Date.parse(ancla)) / (7 * 864e5))
  return CICLO[(((CICLO.indexOf(conocidos[ancla]) + semanas) % 3) + 3) % 3]
}

// Horas de cada día del ciclo. Las habituales se cambian por otras solo si se repiten (dos veces o más y son las más
// frecuentes): así un cambio de turno de un solo día no se copia hacia adelante.
function horasDelCiclo(filas, conocidos) {
  const vistos = {}
  for (const d of filas) {
    const tipo = conocidos[sabadoDe(d.fecha)]
    if (!tipo || turnoSospechoso(d)) continue
    const cuenta = (vistos[`${tipo}-${diaIso(d.fecha)}`] ??= {})
    cuenta[claveDe(d)] = (cuenta[claveDe(d)] ?? 0) + 1
  }
  return (tipo, fecha) => {
    const base = HABITUAL[tipo][esFinde(fecha) ? 0 : 1]
    const cuenta = { ...vistos[`${tipo}-${diaIso(fecha)}`] }
    const claveBase = base ? base.join('-') : 'libre'
    cuenta[claveBase] = (cuenta[claveBase] ?? 0) + 1
    const mejor = Object.keys(cuenta).reduce((a, b) => (cuenta[b] > cuenta[a] ? b : a), claveBase)
    return mejor === 'libre' ? null : mejor.split('-')
  }
}

// Días previstos entre `desde` y `hasta` que no están en `filas`. Vacío si no se reconoce el ciclo.
// `ajuste` ({ sábado: tipo }) corrige el tipo de un fin de semana y, desde ahí, el de los siguientes.
export function predecir(filas, desde, hasta, ajuste = {}) {
  const propios = findesConocidos(filas)
  const conocidos = { ...propios, ...ajuste }
  if (!Object.keys(conocidos).length) return []
  const horas = horasDelCiclo(filas, propios)
  const guardados = new Set(filas.map((d) => d.fecha))
  const dias = []
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
    if (!guardados.has(f)) dias.push(dia(f, horas(tipoFinde(conocidos, sabadoDe(f)), f)))
  }
  return dias
}

// Junta días seguidos con el mismo turno: [{ desde, hasta, libre, entrada, salida }].
export function agrupar(dias) {
  const grupos = []
  for (const d of dias) {
    const g = grupos.at(-1)
    if (g && sumarDias(g.hasta, 1) === d.fecha && claveDe(g) === claveDe(d) && diaIso(d.fecha) !== 6) g.hasta = d.fecha
    else grupos.push({ ...d, desde: d.fecha, hasta: d.fecha })
  }
  return grupos
}
