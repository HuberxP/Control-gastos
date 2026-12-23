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
const cfg={salario_base:1800000,jornada_semanal:null,dias_laborales:[1,2,3,4,5,6],pausa_min:0,auxilio_transporte:true}
const vh=L.valorHora(cfg,'2026-12-01'); ok('valor hora 1.8M/210', Math.abs(vh-1800000/210)<0.01)
// martes 1 dic 2026 6:00-13:00 = 7 h ordinarias diurnas
let r=L.calcularTurno({entrada:L.desdeLocal('2026-12-01','06:00'),salida:L.desdeLocal('2026-12-01','13:00')},cfg)
ok('7 h ordinarias, 0 extra', r.trabajados===420&&r.extra===0&&r.valor===0)
// martes 14:00-23:00: 9 h; 7 ord (14-21: 14-19 diu, 19-21 noc), 2 extra noc
r=L.calcularTurno({entrada:L.desdeLocal('2026-12-01','14:00'),salida:L.desdeLocal('2026-12-01','23:00')},cfg)
ok('tarde: 2 h recargo noct + 2 h extra noct', r.min.ord_noc===120&&r.min.extra_noc===120&&r.min.ord_diu===300)
ok('valor = 2*0.35+2*1.75 horas', Math.abs(r.valor-vh*(2*0.35+2*1.75))<1)
// festivo 8 dic (martes) 6-14: 7 ord festivas + 1 extra festiva diurna
r=L.calcularTurno({entrada:L.desdeLocal('2026-12-08','06:00'),salida:L.desdeLocal('2026-12-08','14:00')},cfg)
ok('festivo: 7 h al 90% + 1 h extra al 215%', r.min.ord_dom_diu===420&&r.min.extra_dom_diu===60&&Math.abs(r.valor-vh*(7*0.9+2.15))<1)
// domingo no laboral: todo extra dominical
r=L.calcularTurno({entrada:L.desdeLocal('2026-12-06','08:00'),salida:L.desdeLocal('2026-12-06','10:00')},cfg)
ok('domingo no laboral = extra dominical', r.min.extra_dom_diu===120)
// turno que cruza medianoche del sábado 5 al domingo 6: 22:00-06:00
r=L.calcularTurno({entrada:L.desdeLocal('2026-12-05','22:00'),salida:L.desdeLocal('2026-12-06','06:00')},cfg)
ok('cruce a domingo: 2 h noct sábado, luego dominical', r.min.ord_noc===120&&r.min.ord_dom_noc===300&&r.min.extra_dom_noc===60)
// pausa
r=L.calcularTurno({entrada:L.desdeLocal('2026-12-01','07:00'),salida:L.desdeLocal('2026-12-01','15:00')},{...cfg,pausa_min:60})
ok('pausa 60 min descuenta', r.trabajados===420&&r.extra===0)
r=L.calcularTurno({entrada:L.desdeLocal('2026-12-01','06:10'),salida:L.desdeLocal('2026-12-01','18:20')},cfg)
ok('redondeo 6:10 a 18:20 = 12 h (7 ord + 5 extra)', r.trabajados===720&&r.real===730&&r.extra===300)
r=L.calcularTurno({entrada:L.desdeLocal('2026-12-01','06:00'),salida:L.desdeLocal('2026-12-01','06:50')},cfg)
ok('menos de 1 h = 0 h', r.trabajados===0)
const res=L.resumenPeriodo([{entrada:L.desdeLocal('2026-12-01','06:00'),salida:L.desdeLocal('2026-12-01','13:00')}],cfg,{...L.rangoPeriodo('2026-12','q1'),tipo:'q1'})
ok('quincena: salario 900k + auxilio 124.548', res.pago.salario===900000&&res.pago.auxilio===124548&&res.pago.salud===36000)
ok('rango q2 nov', JSON.stringify(L.rangoPeriodo('2026-11','q2'))==='{"desde":"2026-11-16","hasta":"2026-11-30"}')
ok('nov q2 se paga el 15/12', L.fechaPago({ ym: '2026-11', tipo: 'q2' }, 1) === '2026-12-15')
ok('dic q2 se paga el 15/01', L.fechaPago({ ym: '2026-12', tipo: 'q2' }, 1) === '2027-01-15')
ok('dic q1 se paga el 31/12', L.fechaPago({ ym: '2026-12', tipo: 'q1' }, 1) === '2026-12-31')
ok('colilla 15/12 paga nov q2', JSON.stringify(L.quincenaPagada('2026-12-15', 1)) === '{"ym":"2026-11","tipo":"q2"}')
ok('colilla 15/01 paga dic q2', JSON.stringify(L.quincenaPagada('2027-01-15', 1)) === '{"ym":"2026-12","tipo":"q2"}')
ok('desfase 0 = misma quincena', JSON.stringify(L.quincenaPagada('2026-11-30', 0)) === '{"ym":"2026-11","tipo":"q2"}')
process.exit(fallas ? 1 : 0)
