// Pago estimado de la próxima colilla y horas extra. El cálculo es el mismo de Jornada en la app (src/lib/laboral.js).
import { configPorDefecto, fechaPago, moverQuincena, quincenaPagada, rangoPeriodo, resumenPeriodo } from '../../../src/lib/laboral.js'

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
  const config = { ...configPorDefecto, ...((await deps.configLaboral()) ?? {}) }
  const desfase = Number(config.desfase_pago ?? 1)
  const actual = quincenaPagada(hoy, 0)
  const pagada = moverQuincena(actual, -desfase) // la quincena cuyas horas trae la próxima colilla
  const rango = (x) => rangoPeriodo(x.ym, x.tipo)
  const turnos = await deps.marcaciones(rango(pagada).desde, rango(actual).hasta)
  const calcular = (x) => resumenPeriodo(turnos, config, { ...rango(x), tipo: x.tipo }, deps.ahora())
  return { config, desfase, actual, pagada, delPago: calcular(pagada), enCurso: calcular(actual) }
}

const redondo = (neto) => Math.round(neto / 1000) * 1000

// { neto, fecha } de la próxima quincena; neto es null si falta el salario base.
export async function pagoEstimado(deps) {
  const { config, actual, delPago } = await calculos(deps)
  return { neto: Number(config.salario_base) > 0 ? redondo(delPago.pago.neto) : null, fecha: fechaPago(actual, 0) }
}

export async function responderNomina(q, deps, v, pesos) {
  const { config, desfase, actual, pagada, delPago, enCurso } = await calculos(deps)
  const pago = `el pago del ${fechaVoz(fechaPago(actual, 0))}`

  if (q.dato === 'horas' || q.dato === 'extras') {
    const una = (r) => q.dato === 'extras' ? `${horasVoz(r.tot.extra)} extra` : `${horasVoz(r.tot.trabajados)} trabajadas, ${horasVoz(r.tot.extra)} extra`
    const ahora = `En esta quincena ${v.llevas} ${una(enCurso)}, que ${desfase ? `se pagarían el ${fechaVoz(fechaPago(actual, desfase))}` : `entran en ${pago}`}.`
    return desfase ? `${ahora} Para ${pago} cuentan las de ${quincenaVoz(pagada)}: ${una(delPago)}.` : ahora
  }
  if (!(Number(config.salario_base) > 0)) return `Para estimar ${v.tu} pago falta el salario base. Se pone en la aplicación, en Jornada, Configuración.`
  const { neto, recargos } = delPago.pago
  const detalle = delPago.filas.length
    ? `Incluye ${horasVoz(delPago.tot.extra)} extra y ${pesos(recargos)} por extras y recargos de ${quincenaVoz(pagada)}.`
    : `No hay turnos marcados en ${quincenaVoz(pagada)}, así que no suma extras ni recargos.`
  return `Para ${pago} ${v.te} llegarían unos ${pesos(redondo(neto))}, ya con descuentos. ${detalle} Es un estimado, sin contar prima ni novedades.`
}
