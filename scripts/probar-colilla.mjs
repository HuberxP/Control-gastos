// Pruebas del lector y comparador de colillas con una colilla SIMULADA (datos ficticios).
// node scripts/probar-colilla.mjs
import { parsearColilla, clasificar, compararColilla, datosParaIA } from '../src/lib/colilla.js'
let fallas = 0
const ok = (n, c) => { if (!c) fallas++; console.log(c ? 'OK   ' : 'FALLA', n) }
// Salario ficticio 1.800.000/mes → quincena 900.000; valor hora = 1.800.000 / 210 = 8.571,43
const lineas = [
  'EMPRESA FICTICIA S.A.S.  FECHA NOMINA 15/12/2026', 'NIT. 999.999.999-9',
  'CODIGO  12345678  CARGO  OPERARIO', 'NOMBRES  PERSONA DE PRUEBA  C.COSTO.  BOGOTA', 'IDENTIFICACION  12345678  SUELDO BASICO  900.000',
  'CONCEPTOS DEVENGADOS  CONCEPTOS DEDUCCIONES',
  '1105  SALARIO DEVENGADO  15.00  900.000  2140  APORTE PENSION EMPLEADO  41.177',
  '1114  RECARGO NOCTURNO  10.00  30.000  2150  APORTE SALUD EMPLEADO  41.177',
  '1115  HORA EXTRA DIURNA  2.00  21.429  2046  DESCUENTO CASINO  20.000',
  '1135  HORA EXTRA DIURNA  2.00  36.857',
  '1144  RECARGO NOCT FEST 120%  4.00  41.143',
  '1305  SUBSIDIO DE TRANSPORTE  15.00  124.548',
  'SUBTOTALES  1.153.977  102.354', 'NETO PAGADO  1.051.623',
]
const p = parsearColilla(lineas)
ok('fecha 15/12/2026', p.fecha === '2026-12-15')
ok('sueldo básico y neto', p.sueldoBasico === 900000 && p.neto === 1051623)
ok('9 conceptos (2 por línea)', p.conceptos.length === 9)
ok('deducciones detectadas', p.conceptos.filter((c) => c.tipo === 'deduccion').length === 3)
ok('cantidad y valor', p.conceptos.find((c) => c.codigo === '1115').cantidad === 2 && p.conceptos.find((c) => c.codigo === '1115').valor === 21429)
const vh = 1800000 / 210
const cats = Object.fromEntries(p.conceptos.map((c) => [c.codigo, clasificar(c, vh, p.fecha)]))
ok('extra diurna normal vs festiva por porcentaje', cats['1115'] === 'extra_diu' && cats['1135'] === 'extra_dom_diu')
ok('recargo nocturno festivo', cats['1144'] === 'ord_dom_noc' && cats['1114'] === 'ord_noc')
ok('salario, auxilio, salud, pensión', cats['1105'] === 'salario' && cats['1305'] === 'auxilio' && cats['2150'] === 'salud' && cats['2140'] === 'pension' && cats['2046'] === 'otra_deduccion')
const cmp = compararColilla({ conceptos: p.conceptos.map((c) => ({ ...c, categoria: cats[c.codigo] })), salarioMensual: 1800000, jornadaSemanal: 42, fecha: p.fecha, neto: p.neto })
const h = cmp.hallazgos.find((x) => x.concepto.includes('120%'))
ok('detecta 120 % pagado vs 125 % legal', h && h.diferencia === Math.round(41143 - 4 * vh * 1.25))
ok('aportes correctos sin hallazgo', !cmp.hallazgos.some((x) => /Aporte/.test(x.concepto)))
ok('neto cuadra', cmp.netoCalc === 1051623 && !cmp.hallazgos.some((x) => x.concepto === 'Neto pagado'))
ok('conceptos correctos marcados ok', cmp.filas.filter((f) => f.estado === 'ok').length === 5)
const cmp2 = compararColilla({ conceptos: [{ nombre: 'HORA EXTRA', cantidad: 2, valor: 21429, categoria: 'extra_diu' }], salarioMensual: 1800000, jornadaSemanal: 42, fecha: p.fecha, horasApp: { extra_diu: 300 } })
ok('horas marcadas > pagadas genera alerta', cmp2.hallazgos.some((x) => x.concepto.startsWith('Horas') && x.tipo === 'alerta'))
const ia = JSON.stringify(datosParaIA(cmp))
ok('datos para IA sin nombre, cédula, empresa ni NIT', !/PERSONA DE PRUEBA|12345678|FICTICIA|999\.999/.test(ia))
// Conceptos con nombre partido en 3 líneas, prima, bonificación y horas ley
const p2 = parsearColilla(['FECHA NOMINA 15/12/2026', '1105  SALARIO DEVENGADO  15.00  900.000', 'RECARGO DOMIN DIUR', '1125  2.00  32.571', '190%',
  '1130  RECAR NOCT DOMIN 220%  2.00  37.714', '13125  HORAS LEY NOCT.  3.00  45.000', '1342  AUX KPI  100.000', '1570  PRIMA LEGAL  159.00  800.000'])
const c2 = Object.fromEntries(p2.conceptos.map((c) => [c.codigo, clasificar(c, vh, p2.fecha)]))
ok('nombre partido en varias líneas se une', p2.conceptos.find((c) => c.codigo === '1125')?.nombre === 'RECARGO DOMIN DIUR 190%' && p2.conceptos.find((c) => c.codigo === '1125').cantidad === 2)
ok('dominical con hora completa 190 % y 220 %', c2['1125'] === 'dom_diu_completo' && c2['1130'] === 'dom_noc_completo')
ok('horas ley = extra nocturna; prima; bonificación no salarial', c2['13125'] === 'extra_noc' && c2['1570'] === 'prima' && c2['1342'] === 'no_salarial')
const cmp3 = compararColilla({ conceptos: p2.conceptos.map((c) => ({ ...c, categoria: c2[c.codigo] })), salarioMensual: 1800000, jornadaSemanal: 42, fecha: p2.fecha })
ok('prima y bonificación fuera de la base de aportes', cmp3.baseAportes === 900000 + 32571 + 37714 + 45000)
process.exit(fallas ? 1 : 0)
