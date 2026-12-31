import * as L from '../src/lib/laboral.js'
// Pruebas del cálculo laboral con datos simulados: node scripts/probar-laboral.mjs
let fallas = 0
const ok=(n,c)=>{ if(!c) fallas++; console.log(c?'OK   ':'FALLA',n) }
const f26=L.festivos(2026)
ok('festivos 2026 incluyen 16 nov, 12 oct, 7 dic? no; 8 dic', f26.has('2026-11-16')&&f26.has('2026-10-12')&&f26.has('2026-12-08')&&!f26.has('2026-12-07'))
ok('semana santa 2026 (2 y 3 abr)', f26.has('2026-04-02')&&f26.has('2026-04-03'))
ok('jornada 15 jul 2026 = 42', L.jornadaMaxima('2026-07-15')===42 && L.jornadaMaxima('2026-07-14')===44)
ok('dominical 1 jul 2026 = 90', L.recargoDominical('2026-07-01')===90 && L.recargoDominical('2026-06-30')===80)
ok('nocturno desde 19 h (dic 2025)', L.inicioNocturno('2025-12-25')===19 && L.inicioNocturno('2025-12-24')===21)
ok('rango q2 nov', JSON.stringify(L.rangoPeriodo('2026-11','q2'))==='{"desde":"2026-11-16","hasta":"2026-11-30"}')
ok('nov q2 se paga el 15/12', L.fechaPago({ ym: '2026-11', tipo: 'q2' }, 1) === '2026-12-15')
ok('dic q2 se paga el 15/01', L.fechaPago({ ym: '2026-12', tipo: 'q2' }, 1) === '2027-01-15')
ok('dic q1 se paga el 31/12', L.fechaPago({ ym: '2026-12', tipo: 'q1' }, 1) === '2026-12-31')
ok('colilla 15/12 paga nov q2', JSON.stringify(L.quincenaPagada('2026-12-15', 1)) === '{"ym":"2026-11","tipo":"q2"}')
ok('colilla 15/01 paga dic q2', JSON.stringify(L.quincenaPagada('2027-01-15', 1)) === '{"ym":"2026-12","tipo":"q2"}')
ok('desfase 0 = misma quincena', JSON.stringify(L.quincenaPagada('2026-11-30', 0)) === '{"ym":"2026-11","tipo":"q2"}')
ok('mínimo y auxilio de 2027', L.minimoDe(2027).smmlv===1927746&&L.minimoDe(2027).auxilio===294254)
process.exit(fallas ? 1 : 0)
