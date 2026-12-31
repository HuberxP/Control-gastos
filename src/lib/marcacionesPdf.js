import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { diaIso, horas } from './laboral'
import { horaDe } from './nomina'
import { factorTexto, filasPago, hora12, horasTexto, rangoTexto, turnoTexto } from './nominaTexto'
import { ddmmaaaa, fechaLarga } from './format'

// PDF con las marcaciones de un periodo. Solo da formato: las cifras son las de estimarQuincena(),
// las mismas de la pantalla. Se carga al exportar porque la librería es pesada.
const NEGRO = [11, 12, 13], AMARILLO = [246, 201, 69], GRIS = [95, 99, 107], LINEA = [205, 208, 213], FILA = [246, 246, 247], ESPECIAL = [255, 243, 205]
const MARGEN = 12
const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
// Las fuentes básicas del PDF no tienen el signo menos tipográfico ni los espacios especiales de Intl.
const t = (s) => String(s).replace(/−/g, '-').replace(/[\u00a0\u202f\u2009]/g, ' ')
const minutos = (m) => (m > 0 ? horas(m) : '-')
const DIA = 1440

// Una fila por turno, del más antiguo al más reciente.
export function filasMarcaciones(e) {
  return e.turnos.map((x) => {
    const suma = (f) => x.tramos.filter(f).reduce((a, y) => a + y.min, 0)
    const especial = x.tramos.some((y) => y.dom)
    const otroDia = x.entrada != null && x.salida != null && Math.floor(x.salida / DIA) !== Math.floor(x.entrada / DIA)
    return {
      especial,
      celdas: [
        `${DIAS[diaIso(x.dia) - 1]} ${ddmmaaaa(x.dia)}`, x.entrada == null ? 'Falta' : hora12(horaDe(x.entrada)),
        x.salida != null ? hora12(horaDe(x.salida)) + (otroDia ? '\n(+1 día)' : '') : x.estado === 'en_curso' ? 'En curso' : 'Falta',
        x.turno ? turnoTexto(x.turno) : '-', x.adicionales ? `${x.adicionales} h` : '-', minutos(x.minutos), minutos(suma((y) => y.extra)), minutos(suma((y) => y.noc)), minutos(suma((y) => y.dom)),
        [x.estado === 'incompleto' ? 'Incompleto' : '', especial ? (diaIso(x.dia) === 7 ? 'Domingo' : 'Festivo') : '', especial && x.compensatorio != null ? (x.compensatorio ? 'con compensatorio' : 'sin compensatorio') : '', ...x.filas.map((f) => f.nota)].filter(Boolean).join(' · '),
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

export function crearPdf({ e, titulo, colillas, avisos, logo }) {
  const doc = new jsPDF({ unit: 'mm', format: 'letter' })
  const ancho = doc.internal.pageSize.getWidth(), alto = doc.internal.pageSize.getHeight()
  const util = ancho - MARGEN * 2
  doc.setProperties({ title: `Marcaciones ${titulo}`, creator: 'ESX' })
  doc.setLanguage('es-CO')

  // Encabezado
  doc.setFillColor(...NEGRO).rect(0, 0, ancho, 30, 'F')
  doc.setFillColor(...AMARILLO).rect(0, 30, ancho, 1, 'F')
  if (logo) doc.addImage(logo, 'PNG', ancho - MARGEN - 36.8, 9, 36.8, 12)
  doc.setTextColor(255).setFont('helvetica', 'bold').setFontSize(16).text('Marcaciones de jornada laboral', MARGEN, 13)
  doc.setFont('helvetica', 'normal').setFontSize(11).text(t(titulo), MARGEN, 19.5)
  doc.setFontSize(9).setTextColor(203, 206, 212).text(`Del ${ddmmaaaa(e.desde)} al ${ddmmaaaa(e.hasta)}`, MARGEN, 25)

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
    head: [['Días trabajados', 'Turnos', 'Horas contadas', 'Horas extra', 'Horas nocturnas', 'Dom. y festivos']],
    body: [[e.tot.dias, e.tot.turnos, horas(e.tot.contadas), horas(e.tot.extra), horas(e.tot.nocturnas), horas(e.tot.dominicales)]],
    styles: { ...base.styles, halign: 'center' }, bodyStyles: { fontSize: 11, fontStyle: 'bold' },
  })

  // Marcaciones
  const filas = filasMarcaciones(e)
  seccion('Detalle de marcaciones', 30)
  tabla({
    head: [['Fecha', 'Entrada', 'Salida', 'Turno', 'Adic.', 'Horas contadas', 'Extra', 'Noct.', 'Dom. y fest.', 'Observaciones']],
    body: filas.length ? filas.map((f) => f.celdas) : [[{ content: 'No hay turnos registrados en este periodo.', colSpan: 10, styles: { halign: 'center' } }]],
    foot: filas.length ? [[{ content: 'Total', colSpan: 5 }, horas(e.tot.contadas), horas(e.tot.extra), horas(e.tot.nocturnas), horas(e.tot.dominicales), '']] : undefined,
    columnStyles: { 0: { cellWidth: 25 }, 1: { cellWidth: 19 }, 2: { cellWidth: 19 }, 3: { cellWidth: 23 }, 4: { cellWidth: 12 }, 5: { cellWidth: 18 }, 6: { cellWidth: 14 }, 7: { cellWidth: 14 }, 8: { cellWidth: 16 } },
    didParseCell: ({ section, row, cell }) => { if (section === 'body' && filas[row.index]?.especial) cell.styles.fillColor = ESPECIAL },
  })

  // Pago estimado
  if (e.pago.salario.max > 0) {
    const pago = filasPago(e)
    seccion('Pago estimado', 14 + pago.length * 7)
    tabla({
      head: [[t(`${colillas.length > 1 ? 'Colillas' : 'Colilla'} del ${colillas.map(fechaLarga).join(' y ')}`), 'Horas', 'Factor', 'Valor']],
      body: pago.map((f) => [f.nombre, f.min ? horasTexto(f.min) : '', f.factores ? factorTexto(f.factores) : '', `${f.resta ? '-' : ''}${rangoTexto(f.valor)}`].map((x) => ({ content: t(x), styles: f.total ? { fontStyle: 'bold', fillColor: ESPECIAL } : {} }))),
      columnStyles: { 1: { halign: 'right', cellWidth: 22 }, 2: { halign: 'right', cellWidth: 28 }, 3: { halign: 'right', cellWidth: 48 } },
      didParseCell: ({ section, column, cell }) => { if (section === 'head' && column.index > 0) cell.styles.halign = 'right' },
    })
  }

  // Notas
  avisos.forEach((a) => parrafo(`Atención, ${fechaLarga(a.dia)}: ${a.texto}`))
  parrafo('Las horas se cuentan desde el turno programado, no desde la hora marcada, más las horas adicionales. Las columnas Extra, Noct. y Dom. y fest. son parte de las horas contadas y pueden coincidir entre sí, por eso no se suman. Las filas resaltadas son domingos o festivos.')
  if (e.filas.some((f) => f.clave.startsWith('ley_'))) parrafo('Horas ley: regla por confirmar con nómina.')
  parrafo('Estimación, no es liquidación oficial.')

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
