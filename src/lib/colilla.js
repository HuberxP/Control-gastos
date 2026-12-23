// Colilla de pago: lectura del PDF (en el navegador), interpretación de conceptos y
// comparación con la ley laboral colombiana. Todo el cálculo es determinístico; la IA solo explica.
// El archivo nunca se sube ni se guarda: se lee en el dispositivo y se descarta.
import { porcentaje, minimoDe, APORTE_SALUD, APORTE_PENSION, CATEGORIAS, recargoDominical } from './laboral.js'

// ---------- 1. Texto del PDF ----------
// Reconstruye las líneas agrupando los fragmentos por su posición vertical.
export async function extraerTextoPDF(archivo) {
  const pdfjs = await import('pdfjs-dist')
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()) }).promise
  const lineas = []
  for (let n = 1; n <= Math.min(doc.numPages, 3); n++) {
    const pag = await doc.getPage(n)
    const { items } = await pag.getTextContent()
    lineas.push(...agruparLineas(items.filter((i) => i.str?.trim()).map((i) => ({ x: i.transform[4], y: i.transform[5], s: i.str, w: i.width }))))
  }
  return lineas
}

export function agruparLineas(fragmentos) {
  const filas = []
  for (const f of [...fragmentos].sort((a, b) => b.y - a.y)) {
    const fila = filas.find((r) => Math.abs(r.y - f.y) < 3)
    fila ? fila.f.push(f) : filas.push({ y: f.y, f: [f] })
  }
  return filas.map((r) => r.f.sort((a, b) => a.x - b.x).map((f) => f.s.trim()).join('  '))
}

// ---------- 2. Interpretación ----------
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
const dinero = (s) => Number(String(s).replace(/\./g, '').replace(',', '.'))
const RE_DEDUCCION = /APORTE|SALUD|PENSI|DESCUENTO|DCTO|RETENC|PRESTAMO|EMBARGO|FONDO|CUOTA|LIBRANZA|SOLIDARIDAD|SINDICA|DEDUCC|ANTICIPO|CASINO|POLIZA|SEGURO/
const RE_QTY = /^\d{1,3}[.,]\d{1,2}$/
const RE_MONEY = /^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$|^\d{1,6}$/

// Lee los renglones "código concepto [cantidad] valor" (uno o dos por línea, como en colillas de dos columnas).
// Une conceptos cuyo nombre quedó partido en varias líneas, ej.:
//   "RECARGO DOMIN DIUR" / "1125  0.67  11.155" / "190%"  →  "1125 RECARGO DOMIN DIUR 190% 0.67 11.155"
export function unirLineasPartidas(lineas) {
  const out = [...lineas]
  const soloTexto = (l) => l && !/^\s*\d{3,6}\s/.test(l) && !/\d{1,3}\.\d{3}/.test(l) && /[A-Za-z%]/.test(l) && l.length <= 40 && !/SUBTOTAL|NETO|TOTAL|CONCEPTOS/i.test(l)
  for (let i = 0; i < out.length; i++) {
    const m = out[i]?.match(/^\s*(\d{3,6})\s+([\d.,\s]+)$/)
    if (!m) continue
    const antes = soloTexto(out[i - 1]) ? out[i - 1].trim() : ''
    const despues = soloTexto(out[i + 1]) && out[i + 1].trim().length <= 12 ? out[i + 1].trim() : ''
    if (!antes && !despues) continue
    out[i] = `${m[1]}  ${[antes, despues].filter(Boolean).join(' ')}  ${m[2].trim()}`
    if (antes) out[i - 1] = ''
    if (despues) out[i + 1] = ''
  }
  return out.filter(Boolean)
}

export function parsearColilla(lineasOriginales) {
  const lineas = unirLineasPartidas(lineasOriginales)
  const texto = lineas.join('\n')
  const t = norm(texto)
  const r = { conceptos: [], fecha: null, sueldoBasico: null, neto: null }
  const f = t.match(/FECHA\s*(?:DE\s*)?(?:NOMINA|PAGO|CORTE)?[^\d]{0,15}(\d{2})\/(\d{2})\/(\d{4})/) || t.match(/(\d{2})\/(\d{2})\/(\d{4})/)
  if (f) r.fecha = `${f[3]}-${f[2]}-${f[1]}`
  const sb = t.match(/SUELDO\s+BASICO\s+([\d.]+)/) || t.match(/SALARIO\s+BASICO\s+([\d.]+)/)
  if (sb) r.sueldoBasico = dinero(sb[1])
  const nt = t.match(/NETO\s+(?:A\s+)?PAGAD[OA]\s+\$?\s*([\d.]+)/) || t.match(/NETO\s+\$?\s*([\d.]+)/)
  if (nt) r.neto = dinero(nt[1])

  for (const linea of lineas) {
    const L = norm(linea).replace(/\s+/g, ' ').trim()
    if (/^(SUBTOTAL|TOTAL|NETO|CODIGO|NOMBRE|IDENTIFICACION|CARGO|NIT|CONCEPTOS)/.test(L)) continue
    // Cada renglón empieza con un código numérico seguido de letras.
    const inicios = [...L.matchAll(/(?:^|\s)(\d{3,6})\s+(?=[A-Z])/g)].map((m) => m.index + (m[0].startsWith(' ') ? 1 : 0))
    inicios.forEach((ini, k) => {
      const seg = L.slice(ini, inicios[k + 1] ?? L.length).trim()
      const tok = seg.split(' ')
      const codigo = tok.shift()
      const nums = []
      while (tok.length && (RE_MONEY.test(tok.at(-1)) || RE_QTY.test(tok.at(-1))) && nums.length < 2) nums.unshift(tok.pop())
      if (!nums.length) return
      const valorTxt = nums.at(-1)
      if (!RE_MONEY.test(valorTxt)) return
      const cantidad = nums.length === 2 && RE_QTY.test(nums[0]) ? Number(nums[0].replace(',', '.')) : null
      const nombre = tok.join(' ').trim()
      if (!nombre) return
      const deduccion = RE_DEDUCCION.test(nombre) || (k > 0 && inicios.length > 1 && RE_DEDUCCION.test(nombre))
      r.conceptos.push({ codigo, nombre, cantidad, valor: dinero(valorTxt), tipo: deduccion ? 'deduccion' : 'devengado' })
    })
  }
  return r
}

// ---------- 3. Clasificación ----------
// Categorías de horas que puede traer una colilla (las de la app + dominical con hora completa).
export const CATS_HORAS = [...CATEGORIAS.filter(([k]) => k !== 'ord_diu'),
  ['dom_diu_completo', 'Dominical/Festiva Diurna (hora completa)'], ['dom_noc_completo', 'Dominical/Festiva Nocturna (hora completa)']]
// Para comparar con las marcaciones, la "hora completa" cuenta como la dominical ordinaria.
const EQUIV_APP = { dom_diu_completo: 'ord_dom_diu', dom_noc_completo: 'ord_dom_noc' }
const NO_BASE_APORTES = ['auxilio', 'prima', 'no_salarial']
export const TIPOS_CONCEPTO = [
  ['salario', 'Salario'], ['auxilio', 'Auxilio de Transporte'],
  ...CATS_HORAS,
  ['prima', 'Prima de Servicios'], ['no_salarial', 'Bonificación No Salarial'], ['otro', 'Otro Devengado'],
  ['salud', 'Aporte Salud'], ['pension', 'Aporte Pensión'], ['otra_deduccion', 'Otra Deducción'],
]
export const nombreTipo = (k) => (TIPOS_CONCEPTO.find(([x]) => x === k) || [k, k])[1]
export const ES_HORAS = (k) => CATS_HORAS.some(([c]) => c === k)

// Si la colilla no dice si una hora extra es festiva, se decide por el porcentaje pagado.
export function clasificar(c, valorHora, fecha) {
  const n = norm(c.nombre)
  if (c.tipo === 'deduccion') return /SALUD|EPS/.test(n) ? 'salud' : /PENSI/.test(n) && !/VOLUNT/.test(n) ? 'pension' : 'otra_deduccion'
  if (/TRANSPORTE|CONECTIVIDAD/.test(n)) return 'auxilio'
  if (/PRIMA/.test(n)) return 'prima'
  if (/SALARIO|SUELDO|BASICO/.test(n) && !/EXTRA|RECAR/.test(n)) return 'salario'
  if (/BONIF|KPI|BONO|\bAUX\b|AUXILIO/.test(n)) return 'no_salarial'
  const noc = /NOCT/.test(n), fest = /FEST|DOMIN/.test(n)
  const pagado = c.cantidad && valorHora ? (c.valor / (c.cantidad * valorHora)) * 100 : null
  const masCercano = (cands) => (pagado == null ? cands[0] : cands.reduce((a, b) => (Math.abs(porcentaje(b, fecha) - pagado) < Math.abs(porcentaje(a, fecha) - pagado) ? b : a)))
  // "Horas ley": horas que superan la jornada legal y se pagan como extra.
  if (/EXTRA|HORAS? LEY/.test(n)) {
    if (fest) return noc ? 'extra_dom_noc' : 'extra_dom_diu'
    return noc ? masCercano(['extra_noc', 'extra_dom_noc']) : masCercano(['extra_diu', 'extra_dom_diu'])
  }
  if (/RECAR|DOMIN|FESTIV/.test(n)) {
    if (noc && fest) return masCercano(['ord_dom_noc', 'dom_noc_completo'])
    if (fest) return masCercano(['ord_dom_diu', 'dom_diu_completo'])
    if (noc) return masCercano(['ord_noc', 'ord_dom_noc'])
  }
  return 'otro'
}

// ---------- 4. Comparación ----------
// conceptos: [{ nombre, cantidad, valor, categoria }]; salarioMensual: base del valor hora.
// horasApp: minutos por categoría calculados con las marcaciones del mismo periodo (opcional).
export function compararColilla({ conceptos, salarioMensual, jornadaSemanal, fecha, neto, horasApp, auxilioActivo = true }) {
  const anio = Number((fecha || '2026').slice(0, 4))
  const { smmlv, auxilio } = minimoDe(anio)
  const vh = salarioMensual / (jornadaSemanal * 5)
  const tol = (v) => Math.max(300, Math.abs(v) * 0.005)
  const filas = [], hallazgos = []
  let favor = 0, contra = 0
  const anotar = (dif, h) => { hallazgos.push(h); if (dif < 0) contra += -dif; else favor += dif }

  for (const c of conceptos) {
    const fila = { ...c, esperado: null, pctPagado: null, pctLegal: null, diferencia: null, estado: 'info' }
    if (ES_HORAS(c.categoria) && c.cantidad > 0) {
      fila.pctLegal = porcentaje(c.categoria, fecha)
      fila.pctPagado = Math.round((c.valor / (c.cantidad * vh)) * 1000) / 10
      fila.esperado = Math.round(c.cantidad * vh * fila.pctLegal / 100)
    } else if (c.categoria === 'prima') {
      fila.nota = 'Prima de servicios: se calcula con el salario promedio del semestre y no entra en la base de salud y pensión.'
    } else if (c.categoria === 'otro' && c.cantidad > 0) {
      fila.pctPagado = Math.round((c.valor / (c.cantidad * vh)) * 1000) / 10 // informativo
    } else if (c.categoria === 'salario' && c.cantidad > 0) {
      fila.esperado = Math.round(salarioMensual * c.cantidad / 30)
    } else if (c.categoria === 'auxilio' && c.cantidad > 0) {
      fila.esperado = salarioMensual <= 2 * smmlv && auxilioActivo ? Math.round(auxilio * c.cantidad / 30) : 0
    }
    if (fila.esperado != null) {
      fila.diferencia = c.valor - fila.esperado
      fila.estado = Math.abs(fila.diferencia) <= tol(fila.esperado) ? 'ok' : fila.diferencia < 0 ? 'menos' : 'mas'
      if (fila.estado !== 'ok') anotar(fila.diferencia, {
        tipo: fila.estado === 'menos' ? 'alerta' : 'info', concepto: c.nombre, diferencia: fila.diferencia,
        detalle: ES_HORAS(c.categoria)
          ? `Se pagó al ${fila.pctPagado} % y la ley indica ${fila.pctLegal} % (${nombreTipo(c.categoria)}).`
          : `Se esperaban ${fmt(fila.esperado)} según el salario y los días liquidados.`,
      })
    }
    filas.push(fila)
  }

  const dev = filas.filter((f) => !['salud', 'pension', 'otra_deduccion'].includes(f.categoria))
  const ded = filas.filter((f) => ['salud', 'pension', 'otra_deduccion'].includes(f.categoria))
  const totalDev = dev.reduce((a, f) => a + f.valor, 0)
  const totalDed = ded.reduce((a, f) => a + f.valor, 0)
  const baseAportes = dev.filter((f) => !NO_BASE_APORTES.includes(f.categoria)).reduce((a, f) => a + f.valor, 0)
  // Hipótesis frecuente: la empresa deja por fuera de la base las "horas ley".
  const horasLey = dev.filter((f) => /HORAS? LEY/i.test(f.nombre)).reduce((a, f) => a + f.valor, 0)
  const aportes = {}
  for (const [k, pct] of [['salud', APORTE_SALUD], ['pension', APORTE_PENSION]]) {
    const pagado = ded.filter((f) => f.categoria === k).reduce((a, f) => a + f.valor, 0)
    const esperado = Math.round(baseAportes * pct / 100)
    aportes[k] = { pagado, esperado, baseImplicita: Math.round(pagado * 100 / pct), diferencia: esperado - pagado }
    if (pagado && Math.abs(esperado - pagado) > tol(esperado)) hallazgos.push({
      tipo: 'info', concepto: k === 'salud' ? 'Aporte a salud' : 'Aporte a pensión', diferencia: esperado - pagado,
      detalle: `Descontaron ${fmt(pagado)}, que es el ${pct} % de ${fmt(aportes[k].baseImplicita)}. Sobre lo devengado salarial (${fmt(baseAportes)}, sin auxilio, prima ni bonificaciones) serían ${fmt(esperado)}.`
        + (horasLey && Math.abs(aportes[k].baseImplicita - (baseAportes - horasLey)) <= 2000 ? ` La base que usaron coincide con lo devengado sin las "horas ley" (${fmt(baseAportes - horasLey)}): pregunte por qué esas horas no cotizan.` : ' Conviene preguntar qué base usaron, porque una base menor reduce la cotización a pensión.'),
    })
  }
  if (salarioMensual && salarioMensual < smmlv) hallazgos.push({ tipo: 'alerta', concepto: 'Salario', diferencia: 0, detalle: `El salario mensual (${fmt(salarioMensual)}) es menor que el mínimo de ${anio} (${fmt(smmlv)}).` })
  const netoCalc = totalDev - totalDed
  if (neto != null && Math.abs(neto - netoCalc) > 2) hallazgos.push({ tipo: 'info', concepto: 'Neto pagado', diferencia: neto - netoCalc, detalle: `La colilla dice ${fmt(neto)} y la suma de conceptos da ${fmt(netoCalc)}. Puede faltar un concepto por leer.` })

  // Horas pagadas frente a horas marcadas en la app (mismo periodo).
  let horas = null
  if (horasApp) {
    horas = CATEGORIAS.filter(([k]) => k !== 'ord_diu').map(([k, l]) => ({
      categoria: k, nombre: l,
      colilla: filas.filter((f) => (EQUIV_APP[f.categoria] || f.categoria) === k).reduce((a, f) => a + (f.cantidad || 0), 0),
      app: Math.round((horasApp[k] || 0) / 60 * 100) / 100,
    })).filter((h) => h.colilla || h.app)
    for (const h of horas) if (h.app - h.colilla >= 1) hallazgos.push({
      tipo: 'alerta', concepto: `Horas: ${h.nombre}`, diferencia: -Math.round((h.app - h.colilla) * vh * porcentaje(h.categoria, fecha) / 100),
      detalle: `Sus marcaciones suman ${h.app} h y la colilla paga ${h.colilla} h. Algunas empresas pagan las horas extra con un periodo de atraso: compare también con la quincena anterior.`,
    })
  }

  return {
    fecha, salarioMensual, valorHora: Math.round(vh), jornadaSemanal, smmlv, auxilioLegal: auxilio, recargoDominical: recargoDominical(fecha),
    filas, totalDev, totalDed, netoCalc, neto, aportes, baseAportes, horas, hallazgos,
    resumen: { pagadoDeMenos: Math.round(contra), pagadoDeMas: Math.round(favor) },
  }
}

const fmt = (n) => '$' + Math.round(n).toLocaleString('es-CO')

// ---------- 5. Datos para la IA (anonimizados) ----------
// Solo conceptos genéricos y cifras: nunca nombre, cédula, empresa, NIT, cargo ni centro de costo.
export function datosParaIA(cmp, pregunta, periodoHoras) {
  return {
    pais: 'Colombia', moneda: 'COP', fecha_nomina: cmp.fecha,
    ...(periodoHoras ? { periodo_horas: periodoHoras } : {}),
    reglas_aplicadas: {
      salario_minimo: cmp.smmlv, auxilio_transporte: cmp.auxilioLegal, jornada_semanal_h: cmp.jornadaSemanal,
      valor_hora: cmp.valorHora, formula_valor_hora: `salario mensual / (${cmp.jornadaSemanal} h x 5)`,
      recargo_nocturno_pct: 35, recargo_dominical_festivo_pct: cmp.recargoDominical, extra_diurna_pct: 25, extra_nocturna_pct: 75,
      horario_nocturno: '7:00 p. m. a 6:00 a. m.', aportes_trabajador_pct: { salud: 4, pension: 4 },
    },
    salario_mensual: cmp.salarioMensual,
    conceptos: cmp.filas.map((f) => ({
      concepto: f.nombre.replace(/\d{6,}/g, '').slice(0, 40), tipo: nombreTipo(f.categoria), cantidad: f.cantidad, pagado: f.valor,
      esperado_por_ley: f.esperado, pct_pagado: f.pctPagado, pct_legal: f.pctLegal, diferencia: f.diferencia,
    })),
    total_devengado: cmp.totalDev, total_deducciones: cmp.totalDed, neto_colilla: cmp.neto, neto_calculado: cmp.netoCalc,
    aportes: cmp.aportes, horas_colilla_vs_marcaciones: cmp.horas,
    hallazgos: cmp.hallazgos.map(({ concepto, detalle, diferencia }) => ({ concepto, detalle, diferencia })),
    total_posible_pagado_de_menos: cmp.resumen.pagadoDeMenos,
    ...(pregunta ? { pregunta_usuario: String(pregunta).slice(0, 500) } : {}),
  }
}
