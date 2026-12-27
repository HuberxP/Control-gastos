// Pruebas de la predicción de turnos con datos simulados: node scripts/probar-ciclo.mjs
import assert from 'node:assert/strict'
import { agrupar, findesConocidos, predecir, sabadoDe, tipoFinde } from '../src/lib/ciclo.js'
import { sumarDias } from '../src/lib/horario.js'

const serie = (desde, turnos) => turnos.map((t, i) => {
  const [entrada, salida] = t ? t.split('-').map((h) => `${h}:00:00`) : [null, null]
  return { fecha: sumarDias(desde, i), libre: !t, entrada, salida }
})
const rep = (n, t) => Array(n).fill(t)
const DESCANSO = [...rep(3, null), ...rep(4, '14-22')], DIA = [...rep(3, '06-18'), ...rep(4, '06-14')], NOCHE = [...rep(3, '18-06'), ...rep(4, '22-06')]
const S = '2027-03-06' // sábado
const ver = (d) => (d.libre ? null : `${d.entrada.slice(0, 2)}-${d.salida.slice(0, 2)}`)

const casos = {
  'sábado de la semana del ciclo': () => {
    assert.deepEqual(['2027-03-05', '2027-03-06', '2027-03-07', '2027-03-08', '2027-03-12'].map(sabadoDe), ['2027-02-27', S, S, S, S])
  },
  'sigue el ciclo descanso, día, noche': () => {
    const p = predecir(serie(S, [...DESCANSO, ...DIA]), sumarDias(S, 14), sumarDias(S, 34))
    assert.deepEqual(p.map(ver), [...NOCHE, ...DESCANSO, ...DIA])
  },
  'solo llena lo que falta (lunes de noche sin guardar)': () => {
    const filas = serie(S, [...DESCANSO, ...DIA, '18-06', '18-06'])
    const p = predecir(filas, S, sumarDias(S, 24))
    assert.equal(p[0].fecha, sumarDias(S, 16))
    assert.deepEqual(p.map(ver), ['18-06', ...rep(4, '22-06'), null, null, null, '14-22'])
  },
  'un cambio de un solo día no se copia; uno repetido sí': () => {
    const raro = [...DESCANSO]; raro[3] = '06-14'
    assert.equal(ver(predecir(serie(S, raro), sumarDias(S, 24), sumarDias(S, 24))[0]), '14-22')
    const filas = serie(S, [...raro, ...DIA, ...NOCHE, ...raro])
    assert.equal(ver(predecir(filas, sumarDias(S, 45), sumarDias(S, 45))[0]), '06-14')
  },
  'si el ciclo se corre, manda el último fin de semana': () => {
    const p = predecir(serie(S, [...DIA, ...DIA]), sumarDias(S, 14), sumarDias(S, 21))
    assert.deepEqual(p.map(ver), [...NOCHE, null])
  },
  'el ajuste corrige de ahí en adelante, no hacia atrás': () => {
    const s2 = sumarDias(S, 14)
    const p = predecir(serie(S, DESCANSO), sumarDias(S, 7), sumarDias(S, 27), { [s2]: 'descanso' })
    assert.deepEqual(p.map(ver), [...DIA, ...DESCANSO, ...DIA])
  },
  'también hacia atrás y sin datos': () => {
    assert.equal(tipoFinde({ [S]: 'descanso' }, sumarDias(S, -7)), 'noche')
    assert.deepEqual(predecir([], S, sumarDias(S, 7)), [])
    assert.deepEqual(findesConocidos(serie(S, [null, '06-14'])), {})
  },
  'agrupa días seguidos y separa cada sábado': () => {
    const g = agrupar(predecir(serie(S, DESCANSO), sumarDias(S, 7), sumarDias(S, 20)))
    assert.deepEqual(g.map((x) => [x.desde, x.hasta]), [[7, 9], [10, 13], [14, 16], [17, 20]].map((r) => r.map((n) => sumarDias(S, n))))
  },
}
let fallas = 0
for (const [nombre, prueba] of Object.entries(casos)) {
  try { prueba(); console.log('OK    ', nombre) } catch (e) { fallas++; console.log('FALLA ', nombre, '\n', e.message) }
}
process.exitCode = fallas ? 1 : 0
