// Pruebas de la nómina quincenal: npm run test:nomina
// Los datos de este archivo son SIMULADOS (el repositorio es público). Para repetir las pruebas con cifras reales:
//   NOMINA_REAL=/ruta/privada/nomina-real.json npm run test:nomina
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as N from '../src/lib/nomina.js'
import { desdeLocal, sumarDias } from '../src/lib/laboral.js'

const fila = (id, fecha, entrada, salida, extra = {}) => ({ id, entrada: entrada && desdeLocal(fecha, entrada), salida: salida && desdeLocal(entrada && salida <= entrada ? sumarDias(fecha, 1) : fecha, salida), ...extra })
const desde = '2026-01-01'
const LEY = [['divisor', 210], ['transporte_quincena', 124548], ['horas_dia', 8], ['jornada_semanal', 42], ['noche_inicio', 19], ['noche_fin', 6], ['recargo_nocturno', 35], ['recargo_nocturno_dominical_empresa', 30],
  ['extra_diurna', 25], ['extra_nocturna', 75], ['salud', 4], ['pension', 4], ['minutos_hora_adicional', 45], ['extras_semana', 12]].map(([clave, valor]) => ({ clave, valor, desde }))
const DOMINICAL = [{ clave: 'recargo_dominical', valor: 90, desde: '2026-07-01' }, { clave: 'recargo_dominical', valor: 100, desde: '2027-07-01' }]
const armar = (salario) => [...LEY, ...DOMINICAL, { clave: 'salario_mensual', valor: salario, desde }]

const SIMULADO = {
  salario: 2100000, casino: 60000, prima: 50000, casino_nuevo: 45000, casino_ajuste: 20000, kpi: 100000,
  // [día, entrada, salida, turno esperado, adicionales esperadas, compensatorio]
  marcas: [
    [1, '13:50', '22:44', '14:00-22:00', 0], [2, '13:55', '22:10', '14:00-22:00', 0], [3, '14:04', '22:20', '14:00-22:00', 0], [4, '14:00', '22:30', '14:00-22:00', 0], [5, '08:50', '18:30', '09:00-18:00', 0],
    [6, '08:45', '19:05', '09:00-19:00', 0, true], [7, '05:50', '19:44', '06:00-18:00', 1], [8, '06:01', '18:44', '06:00-18:00', 0, true], [9, '05:55', '18:45', '06:00-18:00', 1], [10, '05:52', '19:00', '06:00-18:00', 1],
    [11, '05:57', '19:30', '06:00-18:00', 1], [12, '06:07', '19:25', '06:00-18:00', 1], [13, '06:02', '18:46', '06:00-18:00', 1, false], [14, '05:51', '18:50', '06:00-18:00', 1], [15, '06:08', '18:55', '06:00-18:00', 1]],
  esperado: { filas: { ord_noc: [12, 42000], extra_diu: [36, 450000], extra_dom_diu: [11, 236500], dom_diu_sin: [8, 152000], dom_diu_con: [16, 144000], ley_diu: [6, 75000] }, contadas: 167, devengado: 2324048, neto: 2098088 },
  colilla: { horas: { ord_noc: 10, extra_diu: 20, extra_dom_diu: 5, dom_diu_sin: 7.5, dom_diu_con: 15.5, ley_diu: 6 }, devengado: 1974048, neto: 1776088, tolerancia: 5 },
}

let fallas = 0
const ok = (nombre, f) => { try { f(); console.log('OK   ', nombre) } catch (e) { fallas++; console.log('FALLA', nombre, '\n     ', e.message.replace(/\n/g, '\n      ')) } }
const cerca = (real, esperado, tol, que) => assert.ok(Math.abs(real - esperado) <= tol, `${que}: dio ${Math.round(real * 100) / 100} y se esperaba ${esperado} (tolerancia ${tol})`)
const Q = '2026-12-1'
const version = (id, desdeQ, valor, extra = {}) => ({ id, desde: desdeQ, valor, suma_base: false, aplica: 'cada', quincenas: [], activo: true, ...extra })

function caso(d, titulo) {
  const marcaciones = d.marcas.map(([dia, e, s, , , comp], i) => fila(i + 1, `2026-12-${String(dia).padStart(2, '0')}`, e, s, { compensatorio: comp ?? null }))
  const casino = { id: 1, nombre: 'Descuento casino', tipo: 'descuento', versiones: [version(1, Q, d.casino)] }
  const prima = { id: 2, nombre: 'Prima legal', tipo: 'ingreso', versiones: [version(2, Q, d.prima, { aplica: 'elegidas', quincenas: [Q] })] }
  const datos = { marcaciones, parametros: armar(d.salario), opciones: {}, conceptos: [casino, prima], ajustes: [] }
  const de = (q, cambios) => N.estimarQuincena({ ...datos, ...cambios }, q)
  const valor = (e, id) => e.conceptos.find((c) => c.id === id)
  const e = de(Q)

  console.log(`\n${titulo}`)
  ok('Prueba 1: turno y horas adicionales de cada día', () => d.marcas.forEach(([dia, , , turno, adicionales], i) => assert.deepEqual([e.turnos[i].turno, e.turnos[i].adicionales], [turno, adicionales], `día ${dia}`)))
  ok('Prueba 1: horas y valor por concepto', () => {
    for (const [k, [h, v]] of Object.entries(d.esperado.filas)) { const f = e.filas.find((x) => x.clave === k); assert.equal(f?.min / 60, h, `horas ${k}`); cerca(f.valor.min, v, 5, k); assert.equal(f.valor.min, f.valor.max) }
    assert.deepEqual(e.filas.map((f) => f.clave).filter((k) => k !== 'ord_diu').sort(), Object.keys(d.esperado.filas).sort())
  })
  ok('Prueba 1: total de horas, devengado y neto', () => { assert.equal(e.tot.contadas / 60, d.esperado.contadas); cerca(e.pago.devengado.min, d.esperado.devengado, 5, 'devengado'); cerca(e.pago.neto.min, d.esperado.neto, 5, 'neto') })
  ok('Prueba 2: con las horas pagadas en la colilla', () => {
    const factores = N.factoresDe(datos, '2026-12-01'), vh = N.valorHora(datos, '2026-12-01')
    const r = N.liquidar({ salario: d.salario / 2, transporte: 124548, filas: Object.entries(d.colilla.horas).map(([clave, h]) => ({ clave, valor: h * factores[clave] * vh })), conceptos: e.conceptos, salud: 4, pension: 4 })
    console.log(`        devengado ${Math.round(r.devengado)}, neto ${Math.round(r.neto)}`)
    cerca(r.devengado, d.colilla.devengado, d.colilla.tolerancia, 'devengado'); cerca(r.neto, d.colilla.neto, d.colilla.tolerancia, 'neto')
  })
  ok('Prueba 4.2: la quincena siguiente usa el casino y no la prima', () => { const s = de('2026-12-2'); assert.equal(valor(s, 1).valor, d.casino); assert.deepEqual([valor(s, 2).valor, valor(s, 2).origen], [0, 'no_aplica']) })
  const conCambio = { conceptos: [{ ...casino, versiones: [...casino.versiones, version(3, '2027-01-1', d.casino_nuevo)] }, prima] }
  ok('Prueba 4.3: el casino nuevo rige desde enero y diciembre no cambia', () => {
    assert.deepEqual(['2026-12-1', '2026-12-2', '2027-01-1', '2027-06-2'].map((q) => valor(de(q, conCambio), 1).valor), [d.casino, d.casino, d.casino_nuevo, d.casino_nuevo])
    assert.deepEqual(de(Q, conCambio).pago, e.pago)
  })
  ok('Prueba 4.4: el ajuste vale solo para su quincena', () => {
    const cambios = { ...conCambio, ajustes: [{ concepto_id: 1, quincena: '2027-01-2', valor: d.casino_ajuste }] }
    const v = ['2027-01-1', '2027-01-2', '2027-02-1'].map((q) => valor(de(q, cambios), 1))
    assert.deepEqual(v.map((x) => x.valor), [d.casino_nuevo, d.casino_ajuste, d.casino_nuevo]); assert.deepEqual(v.map((x) => x.origen), ['configuracion', 'ajustado', 'configuracion'])
  })
  ok('Prueba 4.5: el KPI suma completo, o 92 % si cotiza', () => {
    const neto = (suma_base) => de(Q, { conceptos: [casino, prima, { id: 3, nombre: 'KPI', tipo: 'ingreso', versiones: [version(4, Q, d.kpi, { suma_base })] }] }).pago.neto.min - e.pago.neto.min
    cerca(neto(false), d.kpi, 0.01, 'sin cotizar'); cerca(neto(true), d.kpi * 0.92, 0.01, 'cotizando')
  })
  return { datos, e }
}

const { datos, e } = caso(SIMULADO, 'Datos simulados')
if (process.env.NOMINA_REAL) caso(JSON.parse(readFileSync(process.env.NOMINA_REAL)), 'Cifras reales (archivo privado)')

console.log('\nReglas')
const una = (fecha, ent, sal, { opciones = {}, ...extra } = {}, parametros = datos.parametros) => N.estimarQuincena({ marcaciones: [fila(1, fecha, ent, sal, extra)], parametros, opciones, conceptos: [], ajustes: [] }, N.quincenaDeFecha(fecha))
const horasDe = (r) => Object.fromEntries(r.filas.map((f) => [f.clave, f.min / 60]))
const factor = (r, k) => Math.round(r.filas.find((f) => f.clave === k).factores[0] * 100)
const avisos = (r) => r.avisos.map((a) => a.tipo)

ok('Prueba 3: 22:00 a 06:00 = 8 h de recargo nocturno y 0 extras', () => assert.deepEqual(horasDe(una('2026-12-01', '22:00', '06:00')), { ord_noc: 8 }))
ok('Prueba 3: 18:00 a 06:00 = 1 h diurna, 7 h nocturnas y 4 h extra nocturnas', () => assert.deepEqual(horasDe(una('2026-12-01', '18:00', '06:00')), { ord_diu: 1, ord_noc: 7, extra_noc: 4 }))
ok('horas adicionales: 44, 45, 104 y 105 min', () => assert.deepEqual([44, 45, 104, 105, -30].map((m) => N.horasAdicionales(m)), [0, 1, 1, 2, 0]))
ok('marcas repetidas en menos de 5 min se ignoran; a los 5 min no', () => {
  const m = (tipo, min) => ({ tipo, min, fila: null })
  assert.deepEqual(N.unirMarcas([m('entrada', 0), m('entrada', 4), m('salida', 480), m('salida', 483)]), [{ entrada: 0, salida: 480, filas: [] }])
  assert.deepEqual(N.unirMarcas([m('entrada', 0), m('entrada', 5), m('salida', 480)]).map((t) => [t.entrada, t.salida]), [[0, null], [5, 480]])
})
ok('falta una marca: incompleto y sin horas', () => {
  const r = N.estimarQuincena({ ...datos, marcaciones: [fila(1, '2026-12-01', '06:00', null)], conceptos: [] }, Q, Date.parse('2026-12-03T12:00:00-05:00'))
  assert.deepEqual([r.turnos[0].estado, r.tot.contadas, avisos(r)[0]], ['incompleto', 0, 'incompleto'])
  assert.equal(N.estimarQuincena({ ...datos, marcaciones: [fila(1, '2026-12-01', '06:00', null)], conceptos: [] }, Q, Date.parse('2026-12-01T10:00:00-05:00')).turnos[0].estado, 'en_curso')
  assert.deepEqual(N.unirMarcas([{ tipo: 'entrada', min: 0 }, { tipo: 'salida', min: 36 * 60 }]).map((t) => [t.entrada, t.salida]), [[0, null], [null, 2160]])
})
ok('el turno pertenece a la quincena del día en que empieza', () => {
  const m = [fila(1, '2026-12-15', '22:00', '06:00')]
  assert.equal(N.estimarQuincena({ ...datos, marcaciones: m, conceptos: [] }, Q).tot.contadas, 480)
  assert.equal(N.estimarQuincena({ ...datos, marcaciones: m, conceptos: [] }, '2026-12-2').tot.contadas, 0)
})
ok('una entrada pasada la medianoche es un turno del día anterior', () => assert.equal(una('2026-12-02', '00:05', '06:00').turnos[0].dia, '2026-12-01'))
ok('turno corregido a mano', () => assert.deepEqual(horasDe(una('2026-12-01', '05:50', '18:10', { turno: '06:00-14:00' })), { ord_diu: 8, extra_diu: 4 }))
ok('llegar tarde solo avisa; el descuento es opcional', () => {
  const r = una('2026-12-01', '06:30', '14:00'), d = una('2026-12-01', '06:30', '14:00', { opciones: { descontar_tarde: true } })
  assert.ok(avisos(r).includes('tarde')); assert.equal(r.tot.contadas, 480)
  assert.equal(Math.round(r.pago.devengado.min - d.pago.devengado.min), 5000)
})
ok('dos parejas de marcas del mismo turno se cuentan una vez', () => {
  const r = N.estimarQuincena({ ...datos, marcaciones: [fila(1, '2026-12-01', '06:00', '10:00'), fila(2, '2026-12-01', '10:30', '14:00')], conceptos: [] }, Q)
  assert.deepEqual([r.turnos.length, r.tot.contadas, r.turnos[0].filas.length], [1, 480, 2])
})
ok('aviso a 3 min o menos de otra hora', () => { for (const [h, si] of [['14:41', false], ['14:42', true], ['14:44', true], ['14:45', false], ['15:43', true]]) assert.equal(avisos(una('2026-12-01', '06:00', h)).includes('casi'), si, h) })
ok('más de 12 extras por semana avisa y no reduce el pago', () => assert.deepEqual(e.avisos.filter((a) => a.tipo === 'semana').map((a) => a.dia), ['2026-12-07']))
ok('domingo: día de inicio frente a hora calendario', () => {
  assert.deepEqual(horasDe(una('2026-12-05', '22:00', '06:00')), { ord_noc: 8 })
  assert.deepEqual(horasDe(una('2026-12-05', '22:00', '06:00', { compensatorio: true, opciones: { dominical: 'calendario' } })), { ord_noc: 2, dom_noc_con: 6 })
})
ok('factores dominicales: ley, empresa y cambio al 100 % en julio de 2027', () => {
  const noche = (fecha, compensatorio, factores) => factor(una(fecha, '22:00', '06:00', { compensatorio, opciones: { factores } }), compensatorio ? 'dom_noc_con' : 'dom_noc_sin')
  assert.deepEqual([noche('2026-12-06', true, 'ley'), noche('2026-12-06', false, 'ley'), noche('2026-12-06', true, 'empresa'), noche('2026-12-06', false, 'empresa')], [125, 225, 120, 220])
  assert.equal(noche('2027-07-04', true, 'ley'), 135)
  assert.equal(factor(una('2026-12-06', '18:00', '06:00'), 'extra_dom_noc'), 265)
})
ok('compensatorio sin definir: rango mínimo y máximo', () => {
  const r = una('2026-12-06', '06:00', '14:00')
  assert.deepEqual([r.porDefinir.length, Math.round(r.filas[0].valor.min), Math.round(r.filas[0].valor.max)], [1, 72000, 152000])
  assert.equal(r.pago.neto.min, una('2026-12-06', '06:00', '14:00', { compensatorio: true }).pago.neto.min)
  assert.equal(r.pago.neto.max, una('2026-12-06', '06:00', '14:00', { compensatorio: false }).pago.neto.max)
})
const semana = (dias, ent, sal, opciones = {}, extra = {}) => ({ ...datos, conceptos: [], opciones, marcaciones: dias.map((d, i) => fila(i + 1, d, ent, sal, extra)) })
const lunASab = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']
ok('horas ley: van a la quincena del sábado, nocturnas a 1,75', () => {
  const d = semana(lunASab, '22:00', '06:00')
  assert.equal(horasDe(N.estimarQuincena(d, Q)).ley_noc, undefined)
  const s = N.estimarQuincena(d, '2026-12-2'); assert.equal(horasDe(s).ley_noc, 6); assert.equal(factor(s, 'ley_noc'), 175)
  assert.ok(N.rangoMarcaciones(N.rangoQuincena('2026-12-2')).desde <= '2026-12-14')
})
ok('horas ley: las extras no cuentan y no cotizan', () => {
  const s = N.estimarQuincena(semana(lunASab, '06:00', '18:00'), '2026-12-2')
  assert.equal(horasDe(s).ley_diu, 6); cerca(s.pago.devengado.min - s.pago.base.min, 124548 + s.pago.ley.min, 0.01, 'fuera de la base')
})
ok('horas ley: domingo con compensatorio solo si se activa', () => {
  const dias = [...lunASab.slice(0, 5), '2026-12-20']
  assert.equal(horasDe(N.estimarQuincena(semana(dias, '06:00', '14:00', {}, { compensatorio: true }), '2026-12-2')).ley_diu, undefined)
  assert.equal(horasDe(N.estimarQuincena(semana(dias, '06:00', '14:00', { ley_domingos: true }, { compensatorio: true }), '2026-12-2')).ley_diu, 6)
  assert.equal(horasDe(N.estimarQuincena(semana(dias, '06:00', '14:00', { ley_domingos: true }, { compensatorio: false }), '2026-12-2')).ley_diu, undefined)
})
ok('festivos editables', () => {
  assert.equal(una('2026-12-01', '06:00', '14:00', { opciones: { festivos_agregados: ['2026-12-01'] } }).tot.dominicales, 480)
  assert.equal(una('2026-12-08', '06:00', '14:00', { opciones: { festivos_quitados: ['2026-12-08'] } }).tot.dominicales, 0)
})
ok('un valor nuevo rige desde su fecha', () => {
  const p = [...datos.parametros, { clave: 'salario_mensual', valor: 2310000, desde: '2027-01-01' }]
  assert.equal(N.estimarQuincena({ ...datos, parametros: p }, Q).pago.neto.min, e.pago.neto.min)
  assert.equal(N.estimarQuincena({ ...datos, parametros: p }, '2027-01-1').pago.salario.min, 1155000)
})
ok('concepto sin configurar, desactivado e historial', () => {
  const vacio = { id: 9, nombre: 'KPI', tipo: 'ingreso', versiones: [version(1, '2000-01-1', null)] }
  assert.equal(N.valorConcepto(vacio, Q).origen, 'sin_configurar')
  const c = { ...vacio, versiones: [...vacio.versiones, version(2, Q, 100), version(3, '2027-02-1', 200), version(4, '2027-01-1', 150), version(5, '2027-03-1', 150, { activo: false })] }
  assert.deepEqual(['2026-11-2', Q, '2027-01-1', '2027-02-1', '2027-03-1'].map((q) => N.valorConcepto(c, q).origen + N.valorConcepto(c, q).valor), ['sin_configurar0', 'configuracion100', 'configuracion150', 'configuracion150', 'no_aplica0'])
  assert.deepEqual(N.historialConcepto(c).map((v) => [v.valor, v.hasta, v.reemplazada]), [[150, null, false], [150, '2027-02-2', false], [200, '2026-12-2', true], [100, '2026-12-2', false]])
})
ok('mes: junta las dos quincenas', () => {
  const m = N.juntar([e, N.estimarQuincena(datos, '2026-12-2')])
  assert.deepEqual([m.pago.salario.min, m.conceptos[0].valor, m.tot.contadas / 60], [2100000, 120000, 167])
})
ok('comparar con la colilla', () => {
  assert.deepEqual([[100, 80, 120], [70, 80, 120], [130, 80, 120], [null, 1, 1]].map(([p, min, max]) => N.diferencia(p, { min, max })), [0, -10, 10, null])
  assert.equal(N.lineasComparables(e).find((l) => l.clave === 'neto').estimado.min, e.pago.neto.min)
})
ok('salario por debajo del mínimo del año', () => assert.ok(N.estimarQuincena({ ...datos, parametros: armar(1800000) }, '2027-01-1').avisos.some((a) => a.tipo === 'salario')))

console.log(fallas ? `\n${fallas} pruebas fallaron` : '\nTodas las pruebas pasaron')
process.exit(fallas ? 1 : 0)
