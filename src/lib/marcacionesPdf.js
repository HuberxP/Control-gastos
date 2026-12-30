import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { CATEGORIAS, diaIso, fechaLocal, horas, inicioNocturno, porcentajeEmpresa, reglasDe } from './laboral'
import { ddmmaaaa, fechaLarga, money } from './format'

// PDF con las marcaciones de un periodo. Solo da formato: las cifras son las de resumenPeriodo(),
// las mismas de la pantalla. Se carga al exportar porque la librería es pesada.
const NEGRO = [11, 12, 13], AMARILLO = [246, 201, 69], GRIS = [95, 99, 107], LINEA = [205, 208, 213], FILA = [246, 246, 247], ESPECIAL = [255, 243, 205]
const MARGEN = 12
const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
// Las fuentes básicas del PDF no tienen el signo menos tipográfico ni los espacios especiales de Intl.
const t = (s) => String(s).replace(/−/g, '-').replace(/[\u00a0\u202f\u2009]/g, ' ')
const hora = (ts) => t(new Date(ts).toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' }))
const minutos = (m) => (m > 0 ? horas(m) : '-')

// Una fila por turno, del más antiguo al más reciente.
export function filasMarcaciones(res) {
  return [...res.filas].reverse().map((r) => {
    const { entrada, salida, nota, origen } = r.turno
    const otroDia = salida && fechaLocal(salida) !== r.dia
    return {
      especial: r.festivo || r.domingo,
      celdas: [
        `${DIAS[diaIso(r.dia) - 1]} ${ddmmaaaa(r.dia)}`, hora(entrada),
        salida ? hora(salida) + (otroDia ? `\n(${ddmmaaaa(fechaLocal(salida)).slice(0, 5)})` : '') : 'En curso',
        horas(r.real), horas(r.trabajados), minutos(r.extra), minutos(r.nocturnas), minutos(r.dominicales),
        [r.festivo ? 'Festivo' : '', origen === 'manual' ? 'Manual' : '', nota || ''].filter(Boolean).join(' · '),
      ].map(t),
    }
  })
}

const cargarLogo = () => new Promise((ok) => {
  const img = new Image()
  img.onload = () => ok(img)
  img.onerror = () => ok(null) // sin logo el PDF sigue sirviendo
  img.src = '/esx-logo.png'
})

export function crearPdf({ res, config, rango, titulo, pago, logo }) {
  const doc = new jsPDF({ unit: 'mm', format: 'letter' })
  const ancho = doc.internal.pageSize.getWidth(), alto = doc.internal.pageSize.getHeight()
  const util = ancho - MARGEN * 2
  const reglas = reglasDe(config)
  doc.setProperties({ title: `Marcaciones ${titulo}`, creator: 'ESX' })
  doc.setLanguage('es-CO')

  // Encabezado
  doc.setFillColor(...NEGRO).rect(0, 0, ancho, 30, 'F')
  doc.setFillColor(...AMARILLO).rect(0, 30, ancho, 1, 'F')
  if (logo) doc.addImage(logo, 'PNG', ancho - MARGEN - 36.8, 9, 36.8, 12)
  doc.setTextColor(255).setFont('helvetica', 'bold').setFontSize(16).text('Marcaciones de jornada laboral', MARGEN, 13)
  doc.setFont('helvetica', 'normal').setFontSize(11).text(t(titulo), MARGEN, 19.5)
  doc.setFontSize(9).setTextColor(203, 206, 212).text(`Del ${ddmmaaaa(rango.desde)} al ${ddmmaaaa(rango.hasta)}`, MARGEN, 25)

  const base = {
    theme: 'grid', margin: { left: MARGEN, right: MARGEN, top: 14, bottom: 16 },
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 1.7, textColor: NEGRO, lineColor: LINEA, lineWidth: 0.15, valign: 'middle' },
    headStyles: { fillColor: NEGRO, textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: AMARILLO, textColor: NEGRO, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: FILA }, showFoot: 'lastPage', rowPageBreak: 'avoid',
  }
  let y = 37
  const espacio = (mm) => { if (y + mm > alto - 16) { doc.addPage(); y = 16 } }
  const seccion = (texto, reserva) => {
    espacio(reserva)
    doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(...NEGRO).text(texto, MARGEN, y + 3)
    y += 6
  }
  const tabla = (opciones) => { autoTable(doc, { ...base, startY: y, ...opciones }); y = doc.lastAutoTable.finalY + 7 }
  const parrafo = (texto) => {
    doc.setFont('helvetica', 'normal').setFontSize(7.5)
    const lineas = doc.splitTextToSize(t(texto), util)
    espacio(lineas.length * 3.4)
    doc.setTextColor(...GRIS).text(lineas, MARGEN, y)
    y += lineas.length * 3.4 + 1.5
  }

  // Totales del periodo
  tabla({
    head: [['Días trabajados', 'Turnos', 'Horas trabajadas', 'Horas extra', 'Horas nocturnas', 'Dom. y festivos']],
    body: [[res.dias, res.filas.length, horas(res.tot.trabajados), horas(res.tot.extra), horas(res.tot.nocturnas), horas(res.tot.dominicales)]],
    styles: { ...base.styles, halign: 'center' }, bodyStyles: { fontSize: 11, fontStyle: 'bold' },
  })

  // Marcaciones
  const filas = filasMarcaciones(res)
  const real = res.filas.reduce((a, r) => a + r.real, 0)
  seccion('Detalle de marcaciones', 30)
  tabla({
    head: [['Fecha', 'Entrada', 'Salida', 'Tiempo real', 'Horas contadas', 'Extra', 'Nocturnas', 'Dom. y fest.', 'Observaciones']],
    body: filas.length ? filas.map((f) => f.celdas) : [[{ content: 'No hay turnos registrados en este periodo.', colSpan: 9, styles: { halign: 'center' } }]],
    foot: filas.length ? [[{ content: 'Total', colSpan: 3 }, horas(real), horas(res.tot.trabajados), horas(res.tot.extra), horas(res.tot.nocturnas), horas(res.tot.dominicales), '']] : undefined,
    columnStyles: { 0: { cellWidth: 26 }, 1: { cellWidth: 19 }, 2: { cellWidth: 19 }, 3: { cellWidth: 22 }, 4: { cellWidth: 19 }, 5: { cellWidth: 19 }, 6: { cellWidth: 19 }, 7: { cellWidth: 19 } },
    didParseCell: ({ section, row, cell }) => { if (section === 'body' && filas[row.index]?.especial) cell.styles.fillColor = ESPECIAL },
  })

  // Horas por tipo
  const conSalario = config.salario_base > 0
  const cats = CATEGORIAS.filter(([k]) => res.tot.min[k] > 0)
  if (cats.length) {
    seccion('Horas por tipo', 14 + cats.length * 7)
    tabla({
      head: [['Tipo de hora', 'Horas', '% adicional', ...(conSalario ? ['Valor'] : [])]],
      body: cats.map(([k, l]) => [l, (res.tot.min[k] / 60).toFixed(2).replace('.', ','), k === 'ord_diu' ? 'Incluida en el salario' : `${String(porcentajeEmpresa(k, rango.hasta, reglas)).replace('.', ',')} %`,
        ...(conSalario ? [k === 'ord_diu' ? 'En el salario' : t(money(Math.round(res.tot.valorCat[k])))] : [])]),
      columnStyles: { 1: { halign: 'right', cellWidth: 25 }, 2: { cellWidth: 45 }, 3: { halign: 'right', cellWidth: 40 } },
      didParseCell: ({ section, column, cell }) => { if (section === 'head' && [1, 3].includes(column.index)) cell.styles.halign = 'right' },
    })
  }

  // Pago estimado
  if (conSalario) {
    seccion('Pago estimado', 14 + pago.length * 7)
    tabla({
      head: [[{ content: t(`${res.pago.colillas.length > 1 ? 'Colillas' : 'Colilla'} del ${res.pago.colillas.map(fechaLarga).join(' y ')}`), colSpan: 2 }]],
      body: pago.map(([a, b, clase]) => [a, b].map((x) => ({ content: t(x), styles: clase ? { fontStyle: 'bold', fillColor: ESPECIAL } : {} }))),
      columnStyles: { 1: { halign: 'right', cellWidth: 45 } },
    })
  }

  // Notas
  res.alertas.forEach((a) => parrafo(`Atención: ${a}`))
  const nocturno = inicioNocturno(rango.hasta) - 12
  parrafo(`Cada turno se cuenta hacia abajo en horas completas${config.pausa_min > 0 ? ` y descuenta una pausa de ${config.pausa_min} min en turnos de 4 h o más` : ''}. Las horas nocturnas van de ${nocturno}:00 p. m. a 6:00 a. m. Las columnas Extra, Nocturnas y Dom. y fest. son parte de las horas contadas y pueden coincidir entre sí, por eso no se suman. Las filas resaltadas son domingos o festivos.`)
  if (conSalario && reglas.domingo_completo && res.filas.some((r) => r.domingo && !r.festivo)) parrafo(`Las horas ordinarias de domingo se pagan completas: ${porcentajeEmpresa('dom_diu_completo', rango.hasta, reglas)} % de día y ${porcentajeEmpresa('dom_noc_completo', rango.hasta, reglas)} % de noche. El valor de la tabla ya lo incluye.`)
  if (conSalario) parrafo('El pago es una estimación con la ley colombiana vigente y las reglas de pago configuradas; no es una liquidación oficial de nómina.')

  // Pie de cada página
  const generado = t(new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' }))
  const paginas = doc.getNumberOfPages()
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i).setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...GRIS)
    doc.text(`Generado con ESX el ${generado}`, MARGEN, alto - 8)
    doc.text(`Página ${i} de ${paginas}`, ancho - MARGEN, alto - 8, { align: 'right' })
  }
  return doc
}

export async function exportarMarcaciones({ archivo, ...datos }) {
  crearPdf({ ...datos, logo: await cargarLogo() }).save(archivo)
}
