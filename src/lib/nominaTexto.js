// Textos de la nómina que comparten la pantalla, el resumen para copiar y el PDF. No calcula: solo da formato.
import { rangoPeriodo, moverQuincena, nombreQuincena } from './laboral'
import { quincenaDeClave } from './nomina'
import { hora12 } from './horario'
import { money } from './format'

export { hora12 }
export const rangoTexto = ({ min, max }) => (Math.round(min) === Math.round(max) ? money(min) : `${money(min)} a ${money(max)}`)
export const horasTexto = (min) => (min / 60).toLocaleString('es-CO', { maximumFractionDigits: 2 })
export const factorTexto = (fs) => fs.map((f) => f.toLocaleString('es-CO', { minimumFractionDigits: f % 1 ? 2 : 0, maximumFractionDigits: 4 })).join(' a ')
const corta = (h) => { const [a, m] = h.split(':'); return m === '00' ? a : h }
export const turnoTexto = (t) => `${corta(t.slice(0, 5))} a ${corta(t.slice(6))}`
export const quincenaTexto = (q) => { const x = quincenaDeClave(q); return `${nombreQuincena(x)} de ${x.ym.slice(0, 4)}` }

// Colillas en que se paga cada quincena: la 1.ª del mes, el último día; la 2.ª, en la primera quincena del mes siguiente.
export const colillasDe = (quincenas, desfase) => quincenas.map((q) => { const p = moverQuincena(quincenaDeClave(q), desfase); return rangoPeriodo(p.ym, p.tipo).hasta })

// Filas de la tabla de pago: { clave, nombre, min, factores, valor, resta, total, concepto, nota }.
export function filasPago(e, { todos = false } = {}) {
  const p = e.pago, visibles = e.conceptos.filter((c) => todos || c.valor > 0 || c.origen === 'ajustado')
  const deConcepto = (c) => ({ clave: c.clave, nombre: c.nombre, valor: { min: c.valor, max: c.valor }, resta: c.tipo === 'descuento', concepto: c })
  return [
    { clave: 'salario', nombre: 'Salario', valor: p.salario },
    { clave: 'transporte', nombre: 'Auxilio de transporte', valor: p.transporte },
    ...e.filas.map((f) => ({ ...f, nota: f.clave.startsWith('ley_') ? 'Regla por confirmar con nómina' : null, ...(f.clave === 'tarde' && { resta: true, valor: { min: -f.valor.min, max: -f.valor.max } }) })),
    ...visibles.filter((c) => c.tipo === 'ingreso').map(deConcepto),
    { clave: 'devengado', nombre: 'Total devengado', valor: p.devengado, total: true },
    { clave: 'salud', nombre: 'Salud', valor: p.salud, resta: true },
    { clave: 'pension', nombre: 'Pensión', valor: p.pension, resta: true },
    ...visibles.filter((c) => c.tipo === 'descuento').map(deConcepto),
    { clave: 'neto', nombre: 'Neto estimado', valor: p.neto, total: true },
  ]
}
export const AVISOS_PRINCIPALES = ['incompleto', 'casi', 'semana', 'salario', 'revisar']
