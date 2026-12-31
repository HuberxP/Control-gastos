// Pago estimado de la próxima colilla y horas extra. El cálculo es el mismo de Jornada en la app (src/lib/nomina.js).
import { fechaPago, moverQuincena, quincenaPagada } from '../../../src/lib/laboral.js'
import { claveQuincena, estimarQuincena, rangoMarcaciones, rangoQuincena, vigente } from '../../../src/lib/nomina.js'

const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const fechaVoz = (f) => `${Number(f.slice(8))} de ${MES[Number(f.slice(5, 7)) - 1]}`
const quincenaVoz = ({ ym, tipo }) => `la ${tipo === 'q1' ? 'primera' : 'segunda'} quincena de ${MES[Number(ym.slice(5)) - 1]}`

export function horasVoz(min) {
  const h = Math.floor(min / 60), m = Math.round(min % 60)
  const partes = [h ? `${h} ${h === 1 ? 'hora' : 'horas'}` : '', m ? `${m} ${m === 1 ? 'minuto' : 'minutos'}` : ''].filter(Boolean)
  return partes.join(' y ') || 'cero horas'
}

async function calculos(deps) {
  const hoy = deps.hoy()
  const datos = await deps.nomina()
  const desfase = Number(datos.desfase ?? 1)
  const actual = quincenaPagada(hoy, 0)
  const pagada = moverQuincena(actual, -desfase) // la quincena cuyas horas trae la próxima colilla
  const rango = (x) => rangoQuincena(claveQuincena(x))
  const { desde, hasta } = rangoMarcaciones({ desde: rango(pagada).desde, hasta: rango(actual).hasta })
  const marcaciones = await deps.marcaciones(desde, hasta)
  const calcular = (x) => estimarQuincena({ ...datos, marcaciones }, claveQuincena(x), deps.ahora())
  return { conSalario: vigente(datos.parametros, 'salario_mensual', hoy) > 0, desfase, actual, pagada, delPago: calcular(pagada), enCurso: calcular(actual) }
}

const redondo = (neto) => Math.round(neto / 1000) * 1000

// { neto, fecha } de la próxima quincena; neto es null si falta el salario. Si el pago es un rango, usa lo menos que llegaría.
export async function pagoEstimado(deps) {
  const { conSalario, actual, delPago } = await calculos(deps)
  return { neto: conSalario ? redondo(delPago.pago.neto.min) : null, fecha: fechaPago(actual, 0) }
}

export async function responderNomina(q, deps, v, pesos) {
  const { conSalario, desfase, actual, pagada, delPago, enCurso } = await calculos(deps)
  const pago = `el pago del ${fechaVoz(fechaPago(actual, 0))}`

  if (q.dato === 'horas' || q.dato === 'extras') {
    const una = (r) => q.dato === 'extras' ? `${horasVoz(r.tot.extra)} extra` : `${horasVoz(r.tot.contadas)} trabajadas, ${horasVoz(r.tot.extra)} extra`
    const ahora = `En esta quincena ${v.llevas} ${una(enCurso)}, que ${desfase ? `se pagarían el ${fechaVoz(fechaPago(actual, desfase))}` : `entran en ${pago}`}.`
    return desfase ? `${ahora} Para ${pago} cuentan las de ${quincenaVoz(pagada)}: ${una(delPago)}.` : ahora
  }
  if (!conSalario) return `Para estimar ${v.tu} pago falta el salario. Se pone en la aplicación, en Jornada, Configuración.`
  const entre = ({ min, max }) => (redondo(min) === redondo(max) ? `unos ${pesos(redondo(min))}` : `entre ${pesos(redondo(min))} y ${pesos(redondo(max))}`)
  const extras = { min: delPago.pago.recargos.min + delPago.pago.ley.min, max: delPago.pago.recargos.max + delPago.pago.ley.max }
  const detalle = delPago.turnos.length
    ? `Incluye ${horasVoz(delPago.tot.extra)} extra y ${extras.min === extras.max ? pesos(Math.round(extras.min)) : entre(extras)} por extras y recargos de ${quincenaVoz(pagada)}.`
    : `No hay turnos marcados en ${quincenaVoz(pagada)}, así que no suma extras ni recargos.`
  const duda = delPago.porDefinir.length ? ' Depende de si hubo compensatorio por los domingos o festivos.' : ''
  return `Para ${pago} ${v.te} llegarían ${entre(delPago.pago.neto)}, ya con descuentos. ${detalle}${duda} Es una estimación, no es liquidación oficial.`
}
