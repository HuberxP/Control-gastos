// Pruebas de la skill de Alexa con datos simulados: npm run test:alexa
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { armarSemana, corregirTurno, cruzaMedianoche, lunesDe, minutosTurno, moverHorario, proximoDescanso, proximoTurno, semanaDe } from '../src/lib/horario.js'
import { diceTotal, interpretar, montoNuevo, numero, periodo, pinDictado, responder, semanaDicha } from '../supabase/functions/alexa/preguntas.js'
import { anonimizar, atender, autorizada, MAX_ENVIOS_DIA, buscar, paraVoz, pesos, textos } from '../supabase/functions/alexa/logica.js'
import { FRASES, SISTEMA, leerInterpretacion, sePuedeEnviar } from '../supabase/functions/alexa/ia.js'
import { antojoDe, cantidadVoz } from '../supabase/functions/alexa/cocina.js'
import { analisisColoquial, INSULTOS, separarRegano, sinAviso } from '../supabase/functions/alexa/regano.js'

const RESUMEN = {
  hoy: '2026-12-23', saldo_total: 1500000, fijos_pendientes: 300000, saldo_libre: 1200000, gasto_diario: 40000,
  cuentas: [{ nombre: 'Banco A', saldo: 1600000 }, { nombre: 'Efectivo', saldo: -100000 }],
  topes: [{ id: 1, categoria: 'Mercado', tope: 500000, gastado: 200000 }, { id: 2, categoria: 'Ropa', tope: 100000, gastado: 130000 }],
  dias_saldo: 37, mes: { ingresos: 2000000, egresos: 700000 }, deudas: { me_deben: 80000, debo: 200000 },
  recurrentes: [{ nombre: 'Internet', tipo: 'egreso', monto: 300000 }, { nombre: 'Beca', tipo: 'ingreso', monto: 1 }],
}

const turno = (fecha, entrada, salida) => ({ fecha, libre: !entrada, entrada, salida })
const HORARIO = [turno('2026-12-21', '06:00', '14:00'), turno('2026-12-22', '06:00', '14:00'), turno('2026-12-23', '06:00', '14:00'), turno('2026-12-24', '13:30', '21:00'), turno('2026-12-25'), turno('2026-12-26', '22:00', '06:00'), turno('2026-12-27')]

const VALORES = { salario_mensual: 2100000, transporte_quincena: 0, divisor: 210, horas_dia: 8, jornada_semanal: 42, noche_inicio: 19, noche_fin: 6, recargo_dominical: 90, recargo_nocturno: 35, recargo_nocturno_dominical_empresa: 30, extra_diurna: 25, extra_nocturna: 75, salud: 4, pension: 4, minutos_hora_adicional: 45, extras_semana: 12 }
const NOMINA = { parametros: Object.entries(VALORES).map(([clave, valor]) => ({ clave, valor, desde: '2026-01-01' })), conceptos: [], ajustes: [], opciones: {}, desfase: 1 }
const marca = (dia, entrada, salida) => ({ entrada: `${dia}T${entrada}:00-05:00`, salida: `${dia}T${salida}:00-05:00` })
const MARCACIONES = [marca('2026-11-30', '06:00', '18:00'), marca('2026-12-01', '06:00', '16:00'), marca('2026-12-02', '06:00', '15:00'), marca('2026-12-17', '06:00', '15:00')]

const ing = (nombre, cantidad = null, unidad = 'unidad', seccion = 'nevera') => ({ nombre, cantidad, unidad, seccion })
const receta = (id, nombre, ingredientes, mas = {}) => ({ id, nombre, favorita: false, elegida: false, paso: null, hechos: [], chat: [], datos: { minutos: 30, porciones: 2, ingredientes, pasos: ['Pique la cebolla.', 'Cocine 20 minutos.', 'Sirva.'], consejo: '' }, ...mas })
const DESPENSA = [{ nombre: 'Arroz', cantidad: 1000, unidad: 'g', seccion: 'alacena' }, { nombre: 'Huevo', cantidad: 6, unidad: 'unidad', seccion: 'nevera' }, { nombre: 'Leche', cantidad: 0, unidad: 'ml', seccion: 'nevera' }, { nombre: 'Yogur', cantidad: null, unidad: 'ml', vence: '2026-12-01', seccion: 'nevera' }]
const RECETAS = [receta(2, 'Lentejas caseras', [ing('Lentejas', 500, 'g', 'alacena'), ing('Arroz', 200, 'g')], { favorita: true }), receta(1, 'Arroz con huevo', [ing('Arroz', 200, 'g'), ing('Huevo', 2)])]
const NUEVAS = [receta(3, 'Arroz con pollo', [ing('Arroz', 300, 'g'), ing('Pollo', 500, 'g'), ing('Cebolla', 1)]), receta(4, 'Tortilla de huevo', [ing('Huevo', 3)])]

// Simula la base y un DeepSeek que tarda `demora` ms, con un reloj falso.
function simular({ demora = 1000, falla = false, enviados = 0, filas = [], tono = 'formal', fallaRegistro = false, pin = null, nomina = NOMINA, plan = null, cierre = null, despensa = DESPENSA, compras = [], recetas = RECETAS, demoraRecetas = 2000, fallaRecetas = false, preparadas = [], horario = HORARIO } = {}) {
  let reloj = Date.parse('2026-12-23T22:00:00Z')
  const s = { filas, aIA: [], ia: null, envios: 0, tonoEnviado: null, guardados: [], verificados: [], borrados: [], cambiados: [], recetas: structuredClone(recetas), compras: structuredClone(compras), pedidos: [], ajustes: [], listas: [], respuestaIA: { respuesta: 'Sí, a 180 grados.' }, recientes: [
    { id: 9, fecha: '2026-12-23', tipo: 'egreso', monto: '50000', categoria: 'Comidas', cuenta: 'Nu' },
    { id: 8, fecha: '2026-12-22', tipo: 'ingreso', monto: '900000', categoria: null, cuenta: 'Banco A' },
    { id: 7, fecha: '2026-12-22', tipo: 'egreso', monto: '20000', categoria: 'Ropa', cuenta: 'Nu' }] }
  const vista = (f) => f && { ...f, estado: f.lista == null ? f.estado : reloj < f.lista ? 'pendiente' : falla ? 'error' : 'listo' }
  s.avanzar = (ms) => { reloj += ms }
  s.deps = {
    ahora: () => reloj,
    esperar: async (ms) => { reloj += ms },
    tono: async () => tono,
    catalogos: async () => ({
      cuentas: [{ id: 1, nombre: 'Banco A' }, { id: 2, nombre: 'Nu' }],
      categorias: [{ id: 10, nombre: 'Comidas', tipo: 'egreso' }, { id: 11, nombre: 'Ropa', tipo: 'egreso' }, { id: 20, nombre: 'Nómina', tipo: 'ingreso' }],
    }),
    hoy: () => '2026-12-23', // miércoles
    hora: () => s.hora ?? '10:00',
    estadoPin: async () => (s.bloqueado ? 'bloqueado' : pin ? 'activo' : 'sin_pin'),
    verificarPin: async (p) => {
      s.verificados.push(p)
      if (p === pin && !s.bloqueado) return 'ok'
      s.bloqueado ||= s.verificados.filter((x) => x !== pin).length >= 3
      return s.bloqueado ? 'bloqueado' : 'mal'
    },
    plan: async () => plan,
    cierre: async (atras) => { s.atras = atras; return cierre },
    recientes: async (tipo) => s.recientes.filter((m) => !tipo || m.tipo === tipo),
    borrar: async (m) => { s.borrados.push(m); return !s.cambio },
    cambiarMonto: async (m, monto) => { s.cambiados.push([m.id, monto]); return !s.cambio },
    nomina: async () => nomina,
    marcaciones: async (desde, hasta) => { s.rangoTurnos = [desde, hasta]; return MARCACIONES },
    horario: async (desde, hasta) => horario.filter((d) => d.fecha >= desde && d.fecha <= hasta),
    deudas: async () => [
      { tercero: 'Juan Pérez', direccion: 'me_deben', pendiente: '50000', estado: 'activa', fecha_limite: '2026-12-01' },
      { tercero: 'Juan Pérez', direccion: 'me_deben', pendiente: '20000', estado: 'activa', fecha_limite: null },
      { tercero: 'Ana', direccion: 'me_deben', pendiente: '10000', estado: 'pausada', fecha_limite: null },
      { tercero: 'Luis', direccion: 'debo', pendiente: '200000', estado: 'activa', fecha_limite: null },
      { tercero: 'Pagado', direccion: 'debo', pendiente: '0', estado: 'saldada', fecha_limite: null },
    ],
    terceros: async () => ['Juan Pérez', 'Ana', 'Luis', 'Pedro'].map((nombre) => ({ nombre })),
    metas: async () => [{ nombre: 'Viaje', objetivo: 1000000, ahorrado: 400000, activa: true }, { nombre: 'Vieja', objetivo: 1, ahorrado: 0, activa: false }],
    movimientos: async (desde, hasta) => { s.rango = [desde, hasta]; return [
      { tipo: 'egreso', monto: 30000, categoria_id: 10 }, { tipo: 'egreso', monto: 50000, categoria_id: 11 }, { tipo: 'egreso', monto: 5000, categoria_id: null }, { tipo: 'ingreso', monto: 900000, categoria_id: 20 }] },
    ultimosMovimientos: async (tipo, cuantos, rango) => { s.ultimos = [tipo, cuantos, rango && [rango.desde, rango.hasta]]; return [
      { fecha: '2026-12-22', tipo: 'egreso', monto: 30000, categoria: 'Comidas', cuenta: 'Nu' }, { fecha: '2026-12-21', tipo: 'ingreso', monto: 5000, tercero: 'Ana', cuenta: 'Nu' },
      { fecha: '2026-12-20', tipo: 'transferencia', monto: 100, cuenta: 'Nu', cuenta_destino: 'Banco A' }].filter((m) => !tipo || m.tipo === tipo).slice(0, cuantos) },
    registrar: async (m) => { if (fallaRegistro) throw new Error('simulado'); s.guardados.push(m) },
    despensa: async () => despensa,
    compras: async () => s.compras,
    recetas: async () => [...(s.llegan && reloj >= s.llegan ? structuredClone(NUEVAS).reverse() : []), ...s.recetas.map((z) => (s.nueva && reloj >= s.nueva.lista && z.id === s.nueva.id ? { ...z, ...s.nueva.cambios } : z))],
    buscarRecetas: async (p) => { s.pedidos.push(p); if (!fallaRecetas) s.llegan = reloj + demoraRecetas },
    elegirReceta: async (id) => { s.elegida = id },
    guardarAvance: async (id, avance) => { s.avance = [id, avance]; Object.assign(s.recetas.find((z) => z.id === id) ?? {}, avance) },
    preparadas: async () => preparadas,
    marcarPreparada: async (id) => { s.listas.push(id) },
    ajustarReceta: async (r, mensaje, hay, t) => {
      s.ajustes.push([r.id, mensaje])
      const { respuesta, receta: datos } = s.respuestaIA ?? {}
      if (respuesta) s.nueva = { id: r.id, lista: reloj + demora, cambios: { chat: [...r.chat, { de: 'usuario', texto: mensaje }, { de: 'ia', texto: respuesta, t, ...(datos && { receta: true }) }], ...(datos && { datos, paso: null, hechos: [] }) } }
    },
    marcarFavorita: async (id) => { s.favorita = id },
    agregarCompras: async (items) => { s.compras.push(...items.map((i) => ({ comprado: false, ...i }))) },
    resumen: async () => RESUMEN,
    datosIA: async (meses) => { s.meses = meses; return { saldo_total: 1 } },
    interpretarIA: async (texto) => { s.aIA.push(texto); return typeof s.ia === 'string' ? s.ia : s.ia && JSON.stringify(s.ia) },
    leer: async (id) => vista(s.filas.find((f) => f.id === id)),
    pendiente: async () => s.filas.map(vista).find((f) => f.estado === 'pendiente') ?? null,
    ultimo: async () => s.filas.map(vista).filter((f) => f.estado === 'listo').at(-1) ?? null,
    enviadosHoy: async () => enviados,
    iniciar: async (_, t) => {
      s.envios++
      s.tonoEnviado = t
      const f = { id: s.filas.length + 1, creado: new Date(reloj).toISOString(), lista: reloj + demora, resumen: 'Va bien. Ahorre **$1.200.000**.' }
      s.filas.push(f)
      return f
    },
  }
  // slots: { monto: '20000' } → el formato de Alexa
  s.preguntar = (texto, attributes = {}) => s.pedir('PreguntaIntent', attributes, { texto })
  s.pedir = (nombre, attributes = {}, slots = {}) => atender({ request: { type: 'IntentRequest', intent: { name: nombre, slots: Object.fromEntries(Object.entries(slots).map(([k, value]) => [k, { name: k, value }])) } }, session: { attributes } }, s.deps)
  return s
}
const voz = (r) => r.response.outputSpeech.text

const casos = {
  'saldo con fijos pendientes': async () => {
    const r = await simular().pedir('SaldoIntent')
    assert.match(voz(r), /total es 1500000 pesos.*300000 pesos.*1200000 pesos/)
    assert.equal(r.response.shouldEndSession, true)
  },
  'saldo por cuenta con negativo': async () =>
    assert.equal(voz(await simular().pedir('CuentasIntent')), 'Banco A: 1600000 pesos. Efectivo: menos 100000 pesos. En total, 1500000 pesos.'),
  'saldo de una sola cuenta': async () => {
    const s = simular()
    const cuentas = [{ id: 1, nombre: 'Nequi', saldo: 81000 }, { id: 2, nombre: 'Nu', saldo: 2900000 }, { id: 3, nombre: 'Efectivo', saldo: 5000 }]
    s.deps.resumen = async () => ({ ...RESUMEN, cuentas })
    s.deps.catalogos = async () => ({ cuentas, categorias: [] })
    for (const t of ['Nu', 'nu', 'new', 'nubank', 'mi nu']) assert.equal(voz(await s.pedir('SaldoCuentaIntent', {}, { cuenta: t })), 'Nu: 2900000 pesos.', t)
    for (const t of ['cuánto tengo en ne qui', 'cuánto tengo en aquí', 'cuánto tengo en el que', 'cuánta plata tengo en mequi']) assert.equal(voz(await s.preguntar(t)), 'Nequi: 81000 pesos.', t)
    assert.match(voz(await s.pedir('AMAZON.YesIntent')), /^Lo escucho\. Diga la pregunta completa/)
    for (const t of ['aquí', 'ne qui']) assert.equal(voz(await s.pedir('SaldoCuentaIntent', {}, { cuenta: t })), 'Nequi: 81000 pesos.', t)
    for (const t of ['nequi', 'neki', 'el nequi']) assert.equal(voz(await s.pedir('SaldoCuentaIntent', {}, { cuenta: t })), 'Nequi: 81000 pesos.', t)
    for (const t of ['cuánto tengo en nu', 'cuánta plata tengo en nu', 'cuál es mi saldo en nu', 'y en nu', 'nu', 'cuánto tengo ahorrado en nu', 'cuánto hay en la cuenta de nu']) assert.equal(voz(await s.preguntar(t)), 'Nu: 2900000 pesos.', t)
    // Una cuenta que no existe no se contesta con el total.
    assert.match(voz(await s.pedir('SaldoCuentaIntent', {}, { cuenta: 'daviplata' })), /^No reconocí esa cuenta\..*Nequi: 81000 pesos\. Nu: 2900000/)
    assert.match(voz(await s.pedir('SaldoCuentaIntent', {}, { cuenta: 'cada cuenta' })), /En total/)
    for (const t of ['cuánto tengo', 'cuánto tengo en total', 'cuánta plata tengo en este momento', 'cuánto tengo de saldo', 'cuál es mi saldo']) assert.match(voz(await s.preguntar(t)), /saldo total/, t)
    assert.match(voz(await s.preguntar('cómo van mis metas')), /Viaje/)
  },
  'pedir análisis pregunta y no envía': async () => {
    const s = simular()
    const r = await s.pedir('AnalisisIntent', {}, { texto: 'de los últimos tres meses' })
    assert.match(voz(r), /¿Autoriza este envío\?/)
    assert.deepEqual(r.sessionAttributes, { paso: 'permiso', meses: 3 })
    assert.equal(s.envios, 0)
  },
  'decir no: no envía': async () => {
    const s = simular()
    assert.match(voz(await s.pedir('AMAZON.NoIntent', { paso: 'permiso' })), /no envié/)
    assert.equal(s.envios, 0)
  },
  'respuesta confusa al permiso: vuelve a preguntar, no envía': async () => {
    const s = simular()
    assert.match(voz(await s.pedir('AMAZON.FallbackIntent', { paso: 'permiso' })), /¿Autoriza/)
    assert.equal(s.envios, 0)
  },
  'un sí suelto no envía': async () => {
    const s = simular()
    await s.pedir('AMAZON.YesIntent')
    assert.equal(s.envios, 0)
  },
  'decir sí: envía una vez y lee el resumen': async () => {
    const s = simular()
    assert.equal(voz(await s.pedir('AMAZON.YesIntent', { paso: 'permiso' })), 'Análisis de hoy. Va bien. Ahorre 1200000 pesos.')
    assert.equal(s.envios, 1)
  },
  'DeepSeek lento: responde a tiempo y lo lee después': async () => {
    const s = simular({ demora: 9000 })
    const t0 = s.deps.ahora()
    const r = await s.pedir('AMAZON.YesIntent', { paso: 'permiso' })
    assert.ok(s.deps.ahora() - t0 < 6000)
    assert.equal(r.sessionAttributes.paso, 'escuchar')
    assert.match(voz(await s.pedir('AMAZON.YesIntent', r.sessionAttributes)), /Va bien/)
    assert.equal(s.envios, 1)
  },
  'pedir otro mientras uno está en curso no duplica el envío': async () => {
    const s = simular({ demora: 30000 })
    await s.pedir('AMAZON.YesIntent', { paso: 'permiso' })
    await s.pedir('AnalisisIntent')
    await s.pedir('AMAZON.YesIntent', { paso: 'permiso' })
    assert.equal(s.envios, 1)
  },
  'error de DeepSeek': async () =>
    assert.match(voz(await simular({ falla: true }).pedir('AMAZON.YesIntent', { paso: 'permiso' })), /no pudo completar/),
  'límite diario': async () =>
    assert.match(voz(await simular({ enviados: MAX_ENVIOS_DIA }).pedir('AnalisisIntent')), /máximo/),
  'último análisis con fecha, en hora de Colombia': async () => {
    const s = simular({ filas: [{ id: 1, creado: '2026-12-21T03:00:00Z', estado: 'listo', resumen: 'Todo bien.' }] })
    assert.equal(voz(await s.pedir('UltimoAnalisisIntent')), 'Análisis del 20 de diciembre. Todo bien.')
  },
  'el análisis largo se acorta sin perder el regaño': async () => {
    const s = simular({ filas: [{ id: 1, creado: '2026-12-21T03:00:00Z', estado: 'listo', resumen: `## Diagnóstico\n${'Una frase corta. '.repeat(200)}\n\n**Regaño:** deja esa pendejada.` }] })
    const t = voz(await s.pedir('UltimoAnalisisIntent'))
    assert.match(t, /^Análisis del 20 de diciembre\. Diagnóstico\. Una frase/)
    assert.match(t, /corta\. Deja esa pendejada\.$/) // sin anunciarlo, también en los guardados antes
    assert.ok(t.length < 1400)
    assert.deepEqual(separarRegano('Todo bien.'), ['Todo bien.', ''])
    assert.deepEqual(separarRegano('Todo bien.\n\n¿Otra vez domicilios, botaratas?'), ['Todo bien.', '¿Otra vez domicilios, botaratas?'])
    for (const x of ['Regaño: deja eso.', '**Regaño:** deja eso.', '## Regaño\n\ndeja eso.', '**Regaño final**\ndeja eso.', '*Insulto:* deja eso.']) assert.equal(sinAviso(`Bien.\n\n${x}`), 'Bien.\n\nDeja eso.', x)
    assert.equal(sinAviso('Te regaño: ojo. Regaño merecido.'), 'Te regaño: ojo. Regaño merecido.')
  },
  'el insulto se sortea en cada análisis': async () => {
    const dichos = new Set(INSULTOS.map((_, i) => { const p = analisisColoquial(() => i / INSULTOS.length); assert.ok(p.includes(`"${INSULTOS[i]}"`)); return p }))
    assert.equal(dichos.size, INSULTOS.length)
  },
  'últimos movimientos: cuántos, de qué tipo y de cuándo': async () => {
    const s = simular()
    assert.match(voz(await s.preguntar('dime los últimos movimientos')), /^22 de diciembre, gasto de 30000 pesos en Comidas, desde Nu\. 21 de diciembre, ingreso de 5000 pesos con Ana, a Nu\. 20 de diciembre, transferencia de 100 pesos de Nu a Banco A\.$/)
    for (const [t, esperado] of [
      ['mis últimos movimientos', [null, 5, null]], ['los últimos tres movimientos', [null, 3, null]], ['los últimos cincuenta gastos', ['egreso', 10, null]],
      ['cuál fue mi último gasto', ['egreso', 1, null]], ['mis últimos gastos', ['egreso', 5, null]], ['los últimos ingresos', ['ingreso', 5, null]],
      ['qué movimientos hubo hoy', [null, 5, ['2026-12-23', '2026-12-23']]], ['los movimientos de ayer', [null, 5, ['2026-12-22', '2026-12-22']]],
      ['movimientos de esta semana', [null, 5, ['2026-12-21', '2026-12-23']]],
    ]) { await s.preguntar(t); assert.deepEqual(s.ultimos, esperado, t) }
    s.deps.ultimosMovimientos = async () => []
    assert.equal(voz(await s.preguntar('los movimientos de ayer')), 'No hay movimientos registrados ayer.')
  },
  'sin análisis guardados': async () => assert.match(voz(await simular().pedir('UltimoAnalisisIntent')), /Todavía no tiene/),
  'autorización: solo skill, usuario y hora correctos': () => {
    const t = Date.now()
    const c = (skill, user, hora = t) => ({ request: { timestamp: new Date(hora).toISOString() }, context: { System: { application: { applicationId: skill }, user: { userId: user } } } })
    const cfg = { skillId: 's', userId: 'u' }
    assert.equal(autorizada(c('s', 'u'), cfg, t).ok, true)
    assert.equal(autorizada(c('x', 'u'), cfg, t).motivo, 'skill')
    assert.equal(autorizada(c('s', 'x'), cfg, t).motivo, 'usuario')
    assert.equal(autorizada(c('s', 'u', t - 151000), cfg, t).motivo, 'hora')
    assert.equal(autorizada(c('s', 'u', t + 151000), cfg, t).motivo, 'hora')
    assert.equal(autorizada({}, cfg, t).ok, false)
    // Sin secretos configurados nadie entra, ni siquiera una solicitud sin identificadores.
    assert.equal(autorizada(c(undefined, undefined), {}, t).ok, false)
    assert.equal(autorizada(c('s', undefined), { skillId: 's' }, t).ok, false)
  },
  'anonimizar no deja nombres ni descripciones': () => {
    const d = anonimizar({
      resumen: RESUMEN,
      movimientos: [
        { fecha: '2026-12-01', tipo: 'egreso', monto: '100', categoria_id: 1, deuda_id: null, descripcion: 'SECRETO' },
        { fecha: '2026-12-02', tipo: 'egreso', monto: '50', categoria_id: 1, deuda_id: null },
        { fecha: '2026-12-02', tipo: 'transferencia', monto: '999', deuda_id: null },
        { fecha: '2026-12-03', tipo: 'ingreso', monto: '999', deuda_id: 7 },
      ],
      categorias: [{ id: 1, nombre: 'Mercado' }],
      deudas: [{ tercero: 'SECRETO', descripcion: 'SECRETO', direccion: 'debo', pendiente: 10, estado: 'activa' }, { direccion: 'debo', pendiente: 0, estado: 'activa' }],
      metas: [{ nombre: 'SECRETO', objetivo: 5, ahorrado: 1, activa: true }],
    })
    assert.ok(!JSON.stringify(d).includes('SECRETO'))
    assert.deepEqual(d.meses, { '2026-12': { ingresos: 0, egresos: 150, por_categoria: { Mercado: 150 } } })
    assert.equal(d.deudas.length, 1)
  },
  'texto para voz': () => {
    assert.equal(pesos(1), '1 peso')
    assert.equal(paraVoz('## Título\n- Gastó $1.234.567 COP 🎉\n- Subió 12%'), 'Título. Gastó 1234567 pesos. Subió 12 por ciento')
    assert.ok(paraVoz('Una frase corta. '.repeat(200)).length <= 1300)
  },
  'tono cercano: tutea, da los mismos montos y pasa el tono a DeepSeek': async () => {
    const s = simular({ tono: 'cercano' })
    assert.match(voz(await s.pedir('SaldoIntent')), /tienes 1500000 pesos.*300000 pesos.*1200000 pesos/)
    await s.pedir('AMAZON.YesIntent', { paso: 'permiso' })
    assert.equal(s.tonoEnviado, 'cercano')
    for (const i of ['AnalisisIntent', 'AMAZON.HelpIntent', 'AMAZON.FallbackIntent', 'AMAZON.NoIntent', 'UltimoAnalisisIntent'])
      assert.doesNotMatch(voz(await simular({ tono: 'cercano' }).pedir(i)), /\b(usted|su|sus|desea|puede|le entendí)\b/i, i)
  },
  'el permiso informa lo mismo en los dos tonos y nunca envía sin un sí': async () => {
    for (const tono of ['formal', 'cercano']) {
      const s = simular({ tono })
      const r = await s.pedir('AnalisisIntent', {}, { texto: 'de los últimos tres meses' })
      assert.match(voz(r), /DeepSeek (tus|sus) totales de los últimos 3 meses por categoría, (tu|su) saldo, topes, metas y deudas, sin nombres de personas ni descripciones\. ¿.*autoriza/i)
      assert.deepEqual(r.sessionAttributes, { paso: 'permiso', meses: 3 })
      await s.pedir('AMAZON.NoIntent', r.sessionAttributes)
      await s.pedir('AMAZON.FallbackIntent', r.sessionAttributes)
      assert.equal(s.envios, 0)
    }
  },
  'los dos tonos tienen los mismos textos y uno desconocido usa el formal': () => {
    assert.deepEqual(Object.keys(textos('cercano')), Object.keys(textos('formal')))
    assert.equal(textos(undefined), textos('formal'))
  },
  'gasto completo: confirma antes de guardar y guarda una sola vez': async () => {
    const s = simular()
    const r = await s.pedir('GastoIntent', {}, { monto: '20000', categoria: 'comida', cuenta: 'nu', descripcion: 'ninguna' })
    assert.match(voz(r), /un gasto de 20000 pesos, categoría Comidas, desde Nu, con fecha de hoy\. ¿Lo confirma\?/)
    assert.deepEqual(s.guardados, [])
    const fin = await s.pedir('AMAZON.YesIntent', r.sessionAttributes)
    assert.deepEqual(s.guardados, [{ tipo: 'egreso', monto: 20000, categoria_id: 10, cuenta_id: 2 }])
    assert.equal(fin.response.shouldEndSession, true)
    assert.deepEqual(fin.sessionAttributes, {})
    assert.equal(s.envios, 0)
  },
  'gasto: pregunta uno por uno lo que falta': async () => {
    const s = simular()
    const pide = async (slots) => (await s.pedir('GastoIntent', {}, slots)).response.directives?.[0].slotToElicit
    assert.equal(await pide({}), 'monto')
    for (const monto of ['?', '0', '-5', '1.5', '9999999999']) assert.equal(await pide({ monto }), 'monto', monto)
    assert.equal(await pide({ monto: '5000' }), 'categoria')
    assert.equal(await pide({ monto: '5000', categoria: 'nómina' }), 'categoria') // es de ingreso
    assert.equal(await pide({ monto: '5000', categoria: 'ropa' }), 'descripcion')
    // Alexa a veces toma la descripción como una corrección: se vuelve a preguntar.
    const d = await s.pedir('GastoIntent', {}, { monto: '5000', categoria: 'ropa' })
    for (const i of ['CorregirIntent', 'BorrarIntent']) assert.equal((await s.pedir(i, d.sessionAttributes, { texto: 'los del trabajo' })).sessionAttributes.slot, 'descripcion')
    assert.equal(await pide({ monto: '5000', categoria: 'ropa', descripcion: 'camisa' }), 'cuenta')
    assert.equal(await pide({ monto: '5000', categoria: 'ropa', cuenta: 'otro banco', descripcion: 'x' }), 'cuenta')
    assert.equal(await pide({ monto: '5000', categoria: 'ropa', cuenta: 'banco a', descripcion: 'x' }), undefined)
    assert.deepEqual(s.guardados, [])
  },
  'ingreso y sin categoría': async () => {
    const s = simular({ tono: 'cercano' })
    const r = await s.pedir('IngresoIntent', {}, { monto: '900000', categoria: 'nomina', cuenta: 'la cuenta nu' })
    assert.match(voz(r), /ingreso de 900000 pesos, categoría Nómina, en Nu/)
    assert.equal(r.sessionAttributes.mov.tipo, 'ingreso')
    assert.equal((await s.pedir('GastoIntent', {}, { monto: '1000', categoria: 'sin categoría', cuenta: 'nu', descripcion: 'ninguna' })).sessionAttributes.mov.categoria_id, null)
  },
  'movimiento: decir no o algo confuso no guarda': async () => {
    const s = simular()
    const { sessionAttributes: a } = await s.pedir('GastoIntent', {}, { monto: '20000', categoria: 'ropa', cuenta: 'nu', descripcion: 'ninguna' })
    assert.match(voz(await s.pedir('AMAZON.NoIntent', a)), /no registré nada/)
    const otra = await s.pedir('AMAZON.FallbackIntent', a)
    assert.match(voz(otra), /¿Lo confirma\?/)
    assert.deepEqual(otra.sessionAttributes, a)
    await s.pedir('AMAZON.StopIntent', a)
    assert.deepEqual(s.guardados, [])
  },
  'si la base falla no dice que quedó guardado': async () => {
    const s = simular({ fallaRegistro: true })
    const { sessionAttributes: a } = await s.pedir('GastoIntent', {}, { monto: '20000', categoria: 'ropa', cuenta: 'nu', descripcion: 'ninguna' })
    assert.match(voz(await s.pedir('AMAZON.YesIntent', a)), /No pude guardar/)
  },
  'buscar: sinónimos de Alexa y dudas entre varias opciones': () => {
    const op = [{ id: 1, nombre: 'Ahorro A' }, { id: 2, nombre: 'Ahorro B' }, { id: 3, nombre: 'Alquiler' }]
    assert.equal(buscar({ value: 'ahorro' }, op), null)
    assert.equal(buscar({ value: 'ahorros b' }, op).id, 2)
    const arriendo = { value: 'arriendo', resolutions: { resolutionsPerAuthority: [{ status: { code: 'ER_SUCCESS_MATCH' }, values: [{ value: { name: 'Alquiler' } }] }] } }
    assert.equal(buscar(arriendo, op).id, 3)
    assert.equal(buscar(undefined, op), null)
  },
  'análisis: ofrece el guardado, y uno nuevo pide periodo y permiso': async () => {
    const con = () => simular({ filas: [{ id: 1, creado: '2026-12-21T03:00:00Z', estado: 'listo', resumen: 'Todo bien.' }] })
    let s = con()
    const p = await s.pedir('AnalisisIntent')
    assert.match(voz(p), /guardado del 20 de diciembre\. ¿Quiere ese o uno nuevo\?/)
    assert.deepEqual(p.sessionAttributes, { paso: 'analisis' })
    for (const t of ['el último', 'ese', 'el guardado', 'el que ya hiciste', 'léeme el último']) assert.match(voz(await s.preguntar(t, p.sessionAttributes)), /Análisis del 20 de diciembre\. Todo bien/, t)
    for (const i of ['AMAZON.YesIntent', 'AMAZON.FallbackIntent']) assert.deepEqual((await s.pedir(i, p.sessionAttributes)).sessionAttributes, { paso: 'analisis' }, i)
    for (const t of ['uno nuevo', 'el nuevo', 'hazme otro']) assert.deepEqual((await s.preguntar(t, p.sessionAttributes)).sessionAttributes, { paso: 'periodo' }, t)
    const n = await s.pedir('AnalisisNuevoIntent', p.sessionAttributes)
    assert.match(voz(n), /último mes, de los últimos tres meses o de los últimos seis/)
    for (const [t, meses] of [['el último mes', 1], ['un mes', 1], ['los últimos tres meses', 3], ['tres', 3], ['de los últimos 6 meses', 6], ['seis', 6]])
      assert.deepEqual((await s.preguntar(t, n.sessionAttributes)).sessionAttributes, { paso: 'permiso', meses }, t)
    assert.deepEqual((await s.preguntar('no sé', n.sessionAttributes)).sessionAttributes, { paso: 'periodo' })
    assert.equal((await s.pedir('AMAZON.NoIntent', n.sessionAttributes)).response.shouldEndSession, true)
    const permiso = await s.preguntar('último mes', n.sessionAttributes)
    assert.match(voz(permiso), /totales del último mes por categoría/)
    assert.equal(s.envios, 0)
    await s.pedir('AMAZON.YesIntent', permiso.sessionAttributes)
    assert.deepEqual([s.envios, s.meses], [1, 1])
    // Con el periodo dicho no pregunta más; sin nada guardado va directo al periodo.
    s = con()
    assert.deepEqual((await s.preguntar('hazme un análisis de los últimos seis meses')).sessionAttributes, { paso: 'permiso', meses: 6 })
    assert.deepEqual((await simular().pedir('AnalisisIntent')).sessionAttributes, { paso: 'periodo' })
    assert.match(voz(await s.preguntar('mi último análisis')), /Todo bien/)
    const base = { resumen: RESUMEN, categorias: [{ id: 1, nombre: 'Ropa' }], deudas: [], metas: [], movimientos: ['2026-11-28', '2026-12-02'].map((fecha) => ({ fecha, tipo: 'egreso', monto: 10, categoria_id: 1 })) }
    assert.deepEqual(anonimizar({ ...base, periodo: 1 }).meses, { ultimos_30_dias: { ingresos: 0, egresos: 20, por_categoria: { Ropa: 20 } } })
    assert.deepEqual(Object.keys(anonimizar({ ...base, periodo: 6 }).meses), ['2026-11', '2026-12'])
  },
  'gasto: pregunta la descripción después de la categoría': async () => {
    const s = simular()
    const p = await s.pedir('GastoIntent', {}, { monto: '20000', categoria: 'comida', cuenta: 'nu' })
    assert.match(voz(p), /¿Qué descripción le pongo\?/)
    assert.ok(p.response.directives[0].updatedIntent.slots.descripcion)
    const a = p.sessionAttributes
    const mov = { tipo: 'egreso', monto: 20000, categoria_id: 10, cuenta_id: 2 }
    const r = await s.preguntar('almuerzo con los compañeros', a)
    assert.match(voz(r), /desde Nu, descripción: Almuerzo con los compañeros, con fecha de hoy/)
    await s.pedir('AMAZON.YesIntent', r.sessionAttributes)
    assert.deepEqual(s.guardados, [{ ...mov, descripcion: 'Almuerzo con los compañeros' }])
    for (const t of ['ninguna', 'no', 'sin descripción', 'nada', 'ninguna descripción', 'no gracias']) assert.deepEqual((await s.preguntar(t, a)).sessionAttributes.mov, mov, t)
    assert.deepEqual((await s.pedir('AMAZON.NoIntent', a)).sessionAttributes.mov, mov)
    for (const [t, d] of [['ponle pago de la luz', 'Pago de la luz'], ['la descripción es regalo de Ana', 'Regalo de Ana'], ['pan', 'Pan'], ['cuánto debo', 'Cuánto debo'], ['nada de dulces', 'Nada de dulces'], ['una camisa', 'Una camisa']])
      assert.equal((await s.preguntar(t, a)).sessionAttributes.mov.descripcion, d, t)
    for (const i of ['AMAZON.YesIntent', 'AMAZON.FallbackIntent']) assert.equal((await s.pedir(i, a)).sessionAttributes.slot, 'descripcion', i)
    assert.equal(voz(await s.pedir('AMAZON.StopIntent', a)), 'Hasta luego.')
    assert.equal((await s.pedir('IngresoIntent', {}, { monto: '1', categoria: 'nomina' })).sessionAttributes.slot, 'cuenta')
  },
  'montos dictados': () => {
    for (const [t, n] of [['veinte mil', 20000], ['20 mil pesos', 20000], ['20.000', 20000], ['un gasto de 20 lucas', 20000], ['un millón y medio', 1500000], ['medio millón', 500000],
      ['dos millones trescientos cincuenta mil', 2350000], ['2 mil 500', 2500], ['ciento veinticinco mil', 125000], ['un gasto', null], ['mil', 1000], ['dos palos', 2000000], ['nada', null]])
      assert.equal(numero(t), n, t)
  },
  'periodos': () => {
    const p = (t, hoy = '2026-12-23') => { const { desde, hasta } = periodo(t, hoy); return `${desde}/${hasta}` }
    assert.equal(p('cuánto gasté'), '2026-12-01/2026-12-31')
    assert.equal(p('ayer'), '2026-12-22/2026-12-22')
    assert.equal(p('esta semana'), '2026-12-21/2026-12-23')
    assert.equal(p('la semana pasada'), '2026-12-14/2026-12-20')
    assert.equal(p('el mes pasado', '2027-01-05'), '2026-12-01/2026-12-31')
    assert.equal(p('en noviembre', '2027-01-05'), '2026-11-01/2026-11-30')
    assert.equal(p('este año'), '2026-01-01/2026-12-23')
  },
  'entiende muchas formas de preguntar': () => {
    const debe = ['quién me debe', 'dame quién me debe', 'cuánto me deben', 'me debe algo Juan', 'a quién le presté plata', 'qué tengo por cobrar', 'quiénes me están debiendo', 'cuánta plata me deben en total']
    const debo = ['a quién le debo', 'cuánto debo', 'cuánto le debo a Luis', 'cuánto estoy debiendo', 'quién me prestó', 'qué tengo por pagar']
    for (const t of debe) assert.deepEqual([interpretar(t).tema, interpretar(t).direccion], ['deudas', 'me_deben'], t)
    for (const t of debo) assert.deepEqual([interpretar(t).tema, interpretar(t).direccion], ['deudas', 'debo'], t)
    const temas = {
      deudas: ['cómo van mis deudas', 'qué deudas tengo vencidas'],
      saldo: ['cuánta plata tengo', 'cuánto hay en nequi', 'cuánto tengo en efectivo', 'dime mi saldo', 'cómo estoy de plata'.replace('cómo estoy', 'cuánto tengo')],
      cuentas: ['cuánto hay en mis cuentas', 'cuánto tengo en cada cuenta', 'discrimina el saldo por cuentas', 'dame el saldo discriminado', 'desglosa mi saldo', 'dónde tengo la plata', 'cuánta plata hay en cada banco', 'discrimínalo', 'y por cuentas'],
      disponible: ['cuánto puedo gastar', 'cuánta plata me queda', 'cuánto tengo libre'],
      ritmo: ['para cuántos días me alcanza', 'cuánto gasto al día'],
      totales: ['cuáles son mis ingresos', 'cuántos son los ingresos', 'cuánto me ha entrado', 'cuánto gané este mes', 'cuánto he gastado', 'cuánto gasté el mes pasado', 'en qué se me va la plata', 'en qué gasto más', 'cuánto llevo gastado en comida', 'cuánto recibí en noviembre'],
      balance: ['ingresos y gastos del mes', 'cómo va el balance'],
      metas: ['cómo van mis metas', 'cuánto llevo ahorrado'],
      topes: ['cómo voy con el presupuesto', 'me pasé de algún tope'],
      fijos: ['qué me falta por pagar', 'qué gastos fijos tengo', 'qué tengo que pagar este mes'],
      ultimos: ['mis últimos movimientos', 'cuál fue mi último gasto', 'qué fue lo último que compré'],
      resumen: ['dame un resumen', 'cómo voy', 'cómo están mis finanzas'],
      horario: ['cuál es mi horario para esta semana', 'a qué hora entro mañana', 'cuándo salgo', 'qué turno tengo el lunes', 'trabajo el domingo', 'qué días descanso', 'a qué hora me toca mañana'],
      nomina: ['cuánto me van a pagar esta quincena', 'cuánto es el estimado del próximo pago', 'estimado para el próximo pago de la quincena', 'cuánto me llega de quincena', 'cuándo me pagan', 'cuántas horas extras he hecho', 'cuántas horas extras he echo', 'cuántas horas he trabajado', 'horas extra'],
      ahorro: ['cuánto puedo ahorrar', 'cuánto debería ahorrar', 'cuánto paso a nu', 'dame un consejo de ahorro', 'cuánta plata muevo al ahorro'],
      analisis: ['dame un consejo', 'analiza mis gastos'], ultimo_analisis: ['léeme el último análisis'],
      registrar: ['gasté veinte mil en comida', 'anótame un gasto de diez mil', 'me pagaron 500 mil', 'quiero agregar un ingreso'],
    }
    for (const [tema, ts] of Object.entries(temas)) for (const t of ts) assert.equal(interpretar(t).tema, tema, t)
    assert.equal(interpretar('qué clima hace').tema, null)
    for (const [t, tema] of [['gastos detallados', 'totales'], ['dame el detalle de mis deudas', 'deudas'], ['cuál es mi saldo', 'saldo']]) assert.equal(interpretar(t).tema, tema, t)
    // Todos los ejemplos con los que se entrena Alexa deben entenderse.
    const seguimiento = ['puedo hacerla en el horno', 'cuánta sal le echo', 'con qué la acompaño', 'el último mes', 'del último mes', 'un mes', 'el guardado', 'el que ya hiciste', 'léeme ese', 'el último', 'almuerzo con los compañeros', 'mercado de la semana', 'ninguna', 'ninguna descripción', 'sin descripción', 'solo una persona', 'lo de Juan', 'a Juan', 'con María', 'con lo que tengo', 'algo sencillo con lo que tengo', 'algo rápido', 'la primera', 'la segunda', 'la tercera', 'esa', 'otras', 'ninguna de esas'] // respuestas a preguntas de Alexa
    const m = JSON.parse(readFileSync(new URL('../supabase/functions/alexa/modelo.es.json', import.meta.url))).interactionModel.languageModel
    for (const { name } of m.types.find((x) => x.name === 'TEXTO').values) assert.ok(interpretar(name.value).tema ?? semanaDicha(name.value, '2026-12-23') ?? (numero(name.value) || diceTotal(name.value) || seguimiento.includes(name.value)), name.value)
  },
  'en general pregunta si quiere el total o una persona, con los nombres': async () => {
    const s = simular()
    const dos = await s.deps.deudas()
    s.deps.deudas = async () => [...dos, { tercero: 'Pedro', direccion: 'debo', pendiente: '30000', estado: 'activa', fecha_limite: null }]
    const debo = await s.preguntar('cuánto debo')
    assert.match(voz(debo), /total o lo de una sola persona\? Le debe a Luis y Pedro\.$/)
    assert.deepEqual(debo.sessionAttributes, { paso: 'deuda', direccion: 'debo' })
    assert.deepEqual(debo.response.directives[0].types[0].values.map((v) => v.name.value), ['Luis', 'Pedro'])
    assert.ok(debo.response.directives[0].types[0].values[0].name.synonyms.includes('a Luis'))
    const deben = await s.preguntar('cuánto me deben')
    assert.match(voz(deben), /Le deben Juan Pérez y Ana\.$/)
    const a = debo.sessionAttributes
    for (const t of ['el total', 'todo', 'con todas las personas', 'el total con todas las personas']) assert.match(voz(await s.preguntar(t, a)), /Debe 230000 pesos en total/, t)
    for (const t of ['Pedro', 'a Pedro', 'solo a pedro', 'cuánto le debo a Pedro']) assert.match(voz(await s.preguntar(t, a)), /^A Pedro le debe 30000 pesos\./, t)
    assert.match(voz(await s.preguntar('juan', deben.sessionAttributes)), /^Juan Pérez le debe 70000 pesos/)
    assert.match(voz(await s.preguntar('cuánto me debe Ana', a)), /^Ana le debe 10000 pesos, en pausa/)
    // Si no reconoce el nombre, repite las opciones; otra pregunta sigue su curso y "no" cierra.
    for (const t of ['solo una persona', 'Ramiro']) assert.deepEqual((await s.preguntar(t, a)).sessionAttributes, a, t)
    assert.deepEqual((await s.pedir('AMAZON.YesIntent', a)).sessionAttributes, a)
    assert.match(voz(await s.preguntar('cuál es mi saldo', a)), /saldo total/)
    assert.equal((await s.preguntar('no', a)).response.shouldEndSession, true)
    // Preguntas ya concretas, o con una sola persona posible: responde directo.
    for (const t of ['a quién le debo', 'cuánto debo en total']) assert.match(voz(await s.preguntar(t)), /230000/, t)
    assert.match(voz(await simular().preguntar('cuánto debo')), /^A Luis le debe 200000 pesos/)
  },
  'responde deudas': async () => {
    const s = simular({ tono: 'cercano' })
    const di = async (t) => voz(await s.preguntar(t))
    assert.equal(await di('quién me debe'), 'Te deben 80000 pesos en total. Juan Pérez te debe 70000 pesos. Ana te debe 10000 pesos, en pausa.')
    assert.equal(await di('cuánto me debe juan'), 'Juan Pérez te debe 70000 pesos.')
    assert.equal(await di('a quién le debo'), 'A Luis le debes 200000 pesos.')
    assert.match(await di('cuánto me debe pedro'), /No encontré/)
    assert.match(await di('qué deudas tengo vencidas'), /Juan Pérez te debe 50000 pesos\. No debes plata en deudas vencidas/)
    assert.equal(voz(await simular().preguntar('a quién le debo')), 'A Luis le debe 200000 pesos.')
  },
  'responde saldo, ingresos, gastos, metas, topes y fijos': async () => {
    const s = simular()
    const di = async (t) => voz(await s.preguntar(t))
    assert.equal(await di('cuánto tengo en efectivo'), 'Efectivo: menos 100000 pesos.')
    assert.equal(await di('cuáles son mis ingresos'), 'Este mes ha recibido 900000 pesos. Lo principal: Nómina, 900000 pesos.')
    assert.equal(await di('cuánto gasté en comida ayer'), 'Ayer ha gastado 30000 pesos en Comidas.')
    assert.deepEqual(s.rango, ['2026-12-22', '2026-12-22'])
    assert.match(await di('en qué se me va la plata'), /85000 pesos\. Lo que más pesa: Ropa, 50000 pesos\. Comidas, 30000/)
    assert.match(await di('cómo va el balance'), /balance es 815000 pesos/)
    assert.equal(await di('cómo van mis metas'), 'Viaje: lleva 400000 pesos de 1000000 pesos y faltan 600000 pesos.')
    assert.match(await di('me pasé de algún tope'), /quedan 300000 pesos\. Ropa: .*30000 pesos por encima/)
    assert.equal(await di('qué me falta por pagar'), 'Le faltan 300000 pesos en gastos fijos este mes. Internet: 300000 pesos.')
    assert.match(await di('cuál fue mi último gasto'), /22 de diciembre, gasto de 30000 pesos en Comidas/)
    assert.match(await di('cómo voy'), /recibido 2000000 pesos y gastado 700000 pesos.*le deben 80000 pesos y debe 200000/)
    assert.match(await di('cuánto puedo gastar'), /1200000 pesos disponibles/)
    assert.match(await di('para cuántos días me alcanza'), /unos 37 días/)
    assert.equal(s.envios, 0)
  },
  'responde el horario': async () => {
    const s = simular({ tono: 'cercano' })
    const di = async (t) => voz(await s.preguntar(t))
    assert.equal(await di('cuál es mi horario para esta semana'), 'Esta semana, del lunes 21 de diciembre al domingo 27 de diciembre: de lunes a miércoles, 8 horas de día, de 6 de la mañana a 2 de la tarde. jueves, 7 horas y 30 minutos de tarde, de 1 y 30 de la tarde a 9 de la noche. viernes, descanso. sábado, 8 horas de noche, de 10 de la noche a 6 de la mañana. domingo, descanso.')
    assert.equal(await di('a qué hora entro mañana'), 'Mañana entras a la 1 y 30 de la tarde y sales a las 9 de la noche.')
    assert.equal(await di('trabajo el domingo'), 'El domingo tienes descanso.')
    assert.equal(await di('qué días descanso esta semana'), 'Esta semana, del lunes 21 de diciembre al domingo 27 de diciembre, descansas viernes y domingo.')
    assert.match(await di('cuál es mi horario de la próxima semana'), /No tienes horario guardado para la próxima semana, del lunes 28 de diciembre al domingo 3 de enero\./)
    assert.match(await di('a qué hora salgo'), /^Hoy entras a las 6 .* sales a las 2 de la tarde/)
    assert.match(await di('a qué hora entro'), /^Mañana entras/) // el de hoy ya empezó
    s.hora = '15:00'
    assert.match(await di('cuándo salgo'), /^Mañana/)
  },
  'resumen de los días de trabajo y próximo descanso': async () => {
    const s = simular({ tono: 'cercano' })
    const di = async (t) => voz(await s.preguntar(t))
    assert.equal(await di('qué días me toca trabajar esta semana'), 'Esta semana, del lunes 21 de diciembre al domingo 27 de diciembre, trabajas 5 días, 39 horas y 30 minutos en total: de lunes a miércoles, de 6 de la mañana a 2 de la tarde. jueves, de 1 y 30 de la tarde a 9 de la noche. sábado, de 10 de la noche a 6 de la mañana. Descansas viernes y domingo.')
    assert.equal(await di('dame un resumen de mi horario de trabajo de esta semana'), await di('qué días me toca trabajar esta semana'))
    assert.equal(await di('cuándo me toca descanso'), 'Tu próximo descanso es el viernes 25 de diciembre. Después, el domingo 27 de diciembre.')
    s.deps.hoy = () => '2026-12-26'
    assert.equal(await di('cuándo descanso'), 'Tu próximo descanso es mañana, domingo 27 de diciembre.')
    s.deps.hoy = () => '2026-12-28'
    assert.match(await di('cuándo descanso'), /No tienes descansos guardados/)
    assert.match(await di('qué días trabajo esta semana'), /No tienes horario guardado para esta semana/)
  },
  'cocinar: pregunta el antojo, propone, elige y anota lo que falta': async () => {
    const s = simular({ tono: 'cercano', pin: '0412' }) // cocinar no pide PIN
    let r = await s.preguntar('qué puedo cocinar hoy')
    assert.match(voz(r), /¿Qué se te antoja\?.*DeepSeek.*despensa/)
    assert.equal(s.pedidos.length, 0)
    r = await s.preguntar('arroz con pollo', r.sessionAttributes)
    assert.deepEqual([s.pedidos[0].antojo, s.pedidos[0].modo, s.pedidos[0].hay.map((p) => p.nombre)], ['arroz con pollo', 'libre', ['Arroz', 'Huevo']]) // ni agotados ni vencidos
    assert.equal(voz(r), 'La primera: Arroz con pollo, 30 minutos, falta una libra de pollo y una unidad de cebolla. La segunda: Tortilla de huevo, 30 minutos, con todo en casa. ¿Cuál hacemos? Si no te gustan, dime: otras.')
    const e = await s.preguntar('la primera', r.sessionAttributes)
    assert.equal(voz(e), 'Listo, quedó elegida Arroz con pollo, para 2 porciones. Te falta una libra de pollo y una unidad de cebolla. Ya lo agregué a la lista de compras. ¿Te digo cómo prepararla, o le cambiamos algo?')
    assert.equal(s.elegida, 3)
    assert.deepEqual(s.compras.map((i) => [i.nombre, i.cantidad, i.para]), [['Pollo', 500, 'Arroz con pollo'], ['Cebolla', 1, 'Arroz con pollo']])
    // Elegirla otra vez no duplica la lista.
    assert.match(voz(await s.preguntar('la de pollo', r.sessionAttributes)), /Ya estaba en la lista/)
    assert.equal(s.compras.length, 2)
    r = await s.preguntar('la segunda', r.sessionAttributes)
    assert.match(voz(r), /Tienes todos los ingredientes\. ¿Te digo cómo prepararla, o le cambiamos algo\?$/)
    assert.match(voz(await s.pedir('AMAZON.YesIntent', r.sessionAttributes)), /^Tortilla de huevo.* Paso 1: Pique la cebolla\./)
  },
  'cocinar: nada sale hacia DeepSeek sin avisar antes': async () => {
    for (const [t, que] of [['quiero comer algo rápido', 'recetas de algo rapido'], ['qué puedo cocinar con lo que tengo', 'recetas con lo que hay en casa'], ['dame una receta de sancocho', 'recetas de sancocho'], ['qué puedo preparar con papa y arroz', 'recetas de papa y arroz']]) {
      const s = simular()
      const r = await s.preguntar(t)
      assert.ok(voz(r).startsWith(`Para buscar ${que}, envío a DeepSeek`), `${t}: ${voz(r)}`)
      assert.equal(s.pedidos.length, 0)
      await s.pedir('AMAZON.FallbackIntent', r.sessionAttributes)
      await s.pedir('AMAZON.NoIntent', r.sessionAttributes)
      assert.equal(s.pedidos.length, 0, t)
      await s.pedir('AMAZON.YesIntent', r.sessionAttributes)
      assert.equal(s.pedidos.length, 1, t)
    }
    const s = simular({ pin: '0412' })
    await s.preguntar('algo con lo que tengo', { paso: 'antojo' }) // suena a saldo, pero es el antojo
    assert.deepEqual([s.pedidos[0].modo, s.pedidos[0].antojo], ['ahorro', ''])
    // Si ya hay una receta con ese nombre, se ofrece antes de pedir otra.
    const r = await s.preguntar('unas lentejas', { paso: 'antojo' })
    assert.match(voz(r), /Ya tiene guardada la receta Lentejas caseras/)
    assert.equal(s.pedidos.length, 1)
    await s.pedir('AMAZON.YesIntent', r.sessionAttributes)
    assert.equal(s.elegida, 2)
    await s.preguntar('otras', r.sessionAttributes)
    assert.equal(s.pedidos.length, 2)
    const vacia = simular({ despensa: [] })
    assert.match(voz(await vacia.preguntar('con lo que tengo', { paso: 'antojo' })), /despensa está vacía/)
    assert.equal(vacia.pedidos.length, 0)
    await vacia.preguntar('sancocho', { paso: 'antojo' })
    assert.equal(vacia.pedidos.length, 1)
  },
  'cocinar: DeepSeek lento o caído': async () => {
    const s = simular({ demoraRecetas: 14000 })
    const t0 = s.deps.ahora()
    let r = await s.preguntar('sancocho', { paso: 'antojo' })
    assert.ok(s.deps.ahora() - t0 < 7000)
    assert.match(voz(r), /¿Miro si ya están\?/)
    s.avanzar(9000)
    r = await s.pedir('AMAZON.YesIntent', r.sessionAttributes)
    assert.match(voz(r), /^La primera: Arroz con pollo/)
    assert.equal(s.pedidos.length, 1) // mirar no vuelve a pedir
    const f = simular({ fallaRecetas: true })
    r = await f.preguntar('sancocho', { paso: 'antojo' })
    f.avanzar(61000)
    r = await f.pedir('AMAZON.YesIntent', r.sessionAttributes)
    assert.match(voz(r), /no pudo enviar/)
    assert.equal(r.response.shouldEndSession, true)
  },
  'preparación paso a paso, aunque se cierre la conversación': async () => {
    const s = simular()
    assert.match(voz(await s.preguntar('cómo la preparo')), /no ha elegido una receta/)
    s.recetas[1].elegida = true
    let r = await s.preguntar('cómo la preparo')
    assert.equal(voz(r), 'Arroz con huevo, para 2 porciones, 3 pasos. Paso 1: Pique la cebolla. Diga siguiente para continuar, o listo para parar.')
    r = await s.preguntar('siguiente', r.sessionAttributes)
    assert.match(voz(r), /^Paso 2: Cocine 20 minutos\./)
    assert.match(voz(await s.preguntar('repite', r.sessionAttributes)), /^Paso 2:/)
    assert.deepEqual(s.recetas[1].hechos, [1])
    assert.match(voz(await s.pedir('AMAZON.NoIntent', r.sessionAttributes)), /paramos en el paso 2\. Cuando vuelva, diga: dame el paso 2/)
    r = await s.preguntar('siguiente paso')
    assert.match(voz(r), /^Paso 3: Sirva\. Ese es el último paso\. ¿Ya quedó lista\?/)
    r = await s.pedir('AMAZON.YesIntent', r.sessionAttributes)
    assert.equal(voz(r), 'Anotado: hoy preparó Arroz con huevo. ¡Buen provecho! ¿La guardo en sus favoritas?')
    assert.deepEqual(s.listas, [1])
    assert.match(voz(await s.pedir('AMAZON.YesIntent', r.sessionAttributes)), /Guardé Arroz con huevo/)
    assert.equal(s.favorita, 1)
    assert.match(voz(await s.preguntar('repite el paso dos')), /^Paso 2:/)
    assert.match(voz(await s.preguntar('cómo preparo las lentejas')), /^Lentejas caseras.*Paso 1/)
    assert.equal(voz(await s.preguntar('qué ingredientes lleva')), 'Arroz con huevo, para 2 porciones: 200 gramos de arroz y 2 unidades de huevo.')
  },
  'cocina: las intenciones propias de Alexa llegan como frases': async () => {
    const s = simular()
    let r = await s.preguntar('qué puedo cocinar hoy')
    assert.deepEqual([r.response.directives[0].type, r.response.directives[0].updatedIntent.name], ['Dialog.ElicitSlot', 'AntojoIntent'])
    await s.pedir('AntojoIntent', r.sessionAttributes, { antojo: 'arroz con pollo' })
    assert.equal(s.pedidos[0].antojo, 'arroz con pollo')
    assert.match(voz(await s.pedir('AntojoIntent', {}, { antojo: 'sancocho' })), /^Para buscar recetas de sancocho/)
    assert.match(voz(await s.pedir('AntojoIntent', {}, { antojo: 'lo que tengo' })), /^Para buscar recetas con lo que hay en casa/)
    assert.match(voz(await s.pedir('PrepararIntent', {}, { receta: 'las lentejas' })), /^Lentejas caseras.*Paso 1/)
    assert.equal(voz(await s.pedir('AgregarCompraIntent', {}, { producto: 'leche y huevos' })), 'Agregué leche y huevos a la lista de compras.')
    s.recetas[1].elegida = true; s.recetas[1].paso = 2
    assert.match(voz(await s.pedir('AMAZON.NextIntent')), /^Paso 3/)
    assert.match(voz(await s.pedir('AMAZON.RepeatIntent')), /^Paso 3/)
    assert.match(voz(await s.pedir('AMAZON.PreviousIntent')), /^Paso 2/)
    assert.match(voz(await s.pedir('AMAZON.NextIntent', { paso: 'preparar', id: 1, n: 1 })), /^Paso 2/)
  },
  'receta: parar con gracias o listo y retomar otro día': async () => {
    for (const fin of ['gracias', 'listo', 'listo gracias', 'ya', 'muchas gracias']) {
      const s = simular({ tono: 'cercano', pin: '0412' })
      s.recetas[1].elegida = true
      let r = await s.preguntar('cómo preparo la receta')
      r = await s.preguntar('siguiente', r.sessionAttributes)
      r = await s.preguntar(fin, r.sessionAttributes)
      assert.equal(voz(r), 'Listo, paramos en el paso 2. Cuando vuelvas, dime: dame el paso 2.', fin)
      assert.equal(r.response.shouldEndSession, true)
      assert.deepEqual([s.recetas[1].paso, s.recetas[1].hechos], [2, [1]])
      for (const t of ['dame el paso 2', 'dame el paso dos y sigue', 'dame el paso 2 siga', 'sigamos con la receta', 'en qué paso voy']) assert.match(voz(await s.preguntar(t)), /^Paso 2:/, t)
      r = await s.preguntar('siguiente', (await s.preguntar('dame el paso 2')).sessionAttributes)
      assert.match(voz(r), /^Paso 3:/)
      assert.match(voz(await s.preguntar('no', r.sessionAttributes)), /Cuando esté lista, dime: ya la preparé/)
      assert.deepEqual(s.listas, [])
      await s.preguntar('ya la preparé')
      assert.deepEqual(s.listas, [1])
      assert.equal(voz(await s.preguntar('listo')), 'Listo, hablamos.')
    }
  },
  'receta: preguntas y cambios con sus palabras': async () => {
    const s = simular({ pin: '0412' })
    s.recetas[1].elegida = true
    const paso2 = { paso: 'preparar', id: 1, n: 2 }
    let r = await s.preguntar('puedo cocinarla en el horno', paso2)
    assert.match(voz(r), /envío a DeepSeek su pregunta, la receta y los productos de su despensa\. ¿Lo autoriza\?/)
    await s.pedir('AMAZON.NoIntent', r.sessionAttributes)
    await s.pedir('AMAZON.FallbackIntent', r.sessionAttributes)
    assert.equal(s.ajustes.length, 0) // sin un sí no sale nada
    r = await s.pedir('AMAZON.YesIntent', r.sessionAttributes)
    assert.deepEqual(s.ajustes, [[1, 'puedo cocinarla en el horno']])
    assert.equal(voz(r), 'Sí, a 180 grados. ¿Otra pregunta, o seguimos con los pasos?')
    assert.equal(r.response.directives[0].updatedIntent.name, 'DudaRecetaIntent')
    // En la misma conversación ya no vuelve a pedir permiso, y se puede seguir con los pasos.
    assert.match(voz(await s.preguntar('siguiente', r.sessionAttributes)), /^Paso 3/)
    assert.equal(s.ajustes.length, 1)
    s.respuestaIA = { respuesta: 'Listo, con carne.', receta: { ...s.recetas[1].datos, ingredientes: [ing('Arroz', 200, 'g'), ing('Carne', 500, 'g')] } }
    r = await s.pedir('SinIngredienteIntent', r.sessionAttributes, { producto: 'huevo' })
    assert.equal(s.ajustes.at(-1)[1], 'no tengo huevo')
    assert.match(voz(r), /^Listo, con carne\. Ya dejé la receta con ese cambio\. Le falta una libra de carne\. Ya lo agregué/)
    assert.equal(s.compras.at(-1).nombre, 'Carne')
    assert.match(voz(await s.pedir('AMAZON.NextIntent', r.sessionAttributes)), /Paso 1/) // la receta cambió: se empieza de nuevo
    // "Tengo una duda" avisa y espera la pregunta; responderla autoriza ese envío.
    const antes = s.ajustes.length
    r = await s.pedir('DudaRecetaIntent')
    assert.match(voz(r), /¿Qué quiere saber o cambiar de la receta\?.*DeepSeek/)
    assert.equal(s.ajustes.length, antes)
    await s.pedir('DudaRecetaIntent', r.sessionAttributes, { duda: 'cuánta sal le echo' })
    assert.deepEqual(s.ajustes.at(-1), [1, 'cuánta sal le echo'])
    assert.match(voz(await s.pedir('AjustarRecetaIntent', {}, { cambio: 'para cuatro personas' })), /¿Lo autoriza\?/)
    for (const t of ['no tengo cebolla', 'cuántos días dura en la nevera', 'qué me recomiendas para acompañar', 'cuánto aceite le pongo']) assert.match(voz(await s.preguntar(t, paso2)), /¿Lo autoriza/, t)
    // Lo que no se oyó bien no avanza de paso ni se envía.
    assert.match(voz(await s.pedir('AMAZON.FallbackIntent', paso2)), /^No le entendí/)
    // Otra receta o el dinero no son preguntas sobre esta.
    assert.match(voz(await s.preguntar('qué puedo cocinar hoy', paso2)), /¿Qué se le antoja\?/)
    assert.match(voz(await s.preguntar('cuál es mi saldo', paso2)), /PIN/)
    // DeepSeek lento o caído
    const l = simular({ demora: 9000 }); l.recetas[1].elegida = true
    r = await l.preguntar('le puedo echar ajo', { ...paso2, ia: true })
    assert.match(voz(r), /¿Miro si ya respondió\?/)
    l.avanzar(5000)
    assert.match(voz(await l.pedir('AMAZON.YesIntent', r.sessionAttributes)), /^Sí, a 180/)
    assert.equal(l.ajustes.length, 1)
    const f = simular(); f.respuestaIA = null
    r = await f.preguntar('le puedo echar ajo', { ...paso2, ia: true })
    f.avanzar(61000)
    assert.match(voz(await f.pedir('AMAZON.YesIntent', r.sessionAttributes)), /La receta sigue igual/)
  },
  'receta: ya preparada, consejo y tiempo antes del turno': async () => {
    const preparadas = [{ nombre: 'Tortilla de huevo', fecha: '2026-12-22' }, { nombre: 'Sancocho', fecha: '2026-11-01' }]
    const s = simular({ tono: 'cercano', preparadas, horario: [turno('2026-12-23', '14:00', '22:00')] })
    s.hora = '13:15'
    let r = await s.preguntar('algo rico', { paso: 'antojo' })
    assert.deepEqual([s.pedidos[0].minutos_libres, s.pedidos[0].preparadas.map((p) => p.nombre)], [45, ['Tortilla de huevo']])
    assert.match(voz(r), /Tortilla de huevo, 30 minutos, con todo en casa, pero ya la hiciste ayer\. Para Arroz con pollo y Tortilla de huevo no te alcanza el tiempo\. .+ ¿Cuál hacemos\?/)
    r = await s.preguntar('la segunda', r.sessionAttributes)
    assert.doesNotMatch(voz(r), /ayer|tiempo/) // ya lo oyó antes de elegir
    s.recetas[0].datos.consejo = 'Haga el doble y congele la mitad.'
    r = await s.preguntar('lentejas caseras', { paso: 'elegir_receta', ids: [2] })
    assert.match(voz(r), /no te alcanza el tiempo.*Un consejo: Haga el doble y congele la mitad\./)
    s.hora = '08:00'
    assert.doesNotMatch(voz(await s.preguntar('lentejas caseras', { paso: 'elegir_receta', ids: [2] })), /tiempo/)
    assert.match(voz(await s.preguntar('dame un consejo de cocina')), /^Para Lentejas caseras: Haga el doble/)
    assert.equal(voz(await s.preguntar('qué cociné ayer')), 'Lo último que preparaste fue Tortilla de huevo ayer y Sancocho hace 52 días.')
    const f = simular({ horario: [turno('2026-12-23', '14:00', '22:00')] })
    f.hora = '13:15'
    assert.match(voz(await f.preguntar('algo rico', { paso: 'antojo' })), /no le alcanza el tiempo: entra a trabajar en 45 minutos\. ¿Cuál prefiere/)
  },
  'voy de compras: la lista y lo que falta para las favoritas': async () => {
    const compras = [{ nombre: 'Jabón', cantidad: null, unidad: 'unidad', comprado: false }, { nombre: 'Pan', cantidad: 1, unidad: 'unidad', comprado: true }]
    const s = simular({ compras, pin: '0412' })
    for (const t of ['voy de compras', 'voy a mercar', 'voy para el d1', 'cuál es mi lista de compras', 'qué me falta comprar', 'qué tengo que comprar']) {
      const r = await s.preguntar(t)
      assert.equal(voz(r), 'En la lista de compras tiene jabón. Para sus favoritas falta: en Lentejas caseras, una libra de lentejas. ¿Lo agrego a la lista?', t)
      if (t === 'voy de compras') s.si = r.sessionAttributes
    }
    assert.match(voz(await s.pedir('AMAZON.YesIntent', s.si)), /Agregué una libra de lentejas/)
    assert.equal(voz(await s.preguntar('voy de compras')), 'En la lista de compras tiene jabón y una libra de lentejas.')
    assert.equal(voz(await s.preguntar('agrega leche y pan a la lista de compras')), 'Agregué leche y pan a la lista de compras.')
    assert.deepEqual(s.compras.slice(-2).map((i) => i.nombre), ['Leche', 'Pan'])
    assert.equal(voz(await s.preguntar('qué tengo en la nevera')), 'En casa tiene 6 unidades de huevo y yogur.')
    assert.match(voz(await s.preguntar('cuáles son mis recetas favoritas')), /son Lentejas caseras\. ¿Cuál prepara\?/)
    assert.equal(voz(await simular({ recetas: [] }).preguntar('voy de compras')), 'Su lista de compras está vacía.')
  },
  'cocina no se queda con las preguntas de dinero': async () => {
    for (const t of ['cuánto gasté en comida', 'cuánto puedo gastar en comidas', 'cuánto me queda para mercado', 'qué me falta por pagar', 'registra un gasto de 20 mil en comida', 'cuánto he gastado en compras', 'a qué hora entro mañana', 'cómo voy', 'cuál fue mi último gasto', 'qué hago para ahorrar', 'cómo cerró la quincena', 'quiero agregar un ingreso', 'cómo van mis metas'])
      assert.notEqual(interpretar(t)?.tema, 'cocina', t)
    assert.deepEqual(['qué puedo cocinar hoy', 'qué cocino', 'quiero arroz con pollo', 'algo rápido', 'dame una receta de pasta para hoy', 'se me antoja una hamburguesa'].map(antojoDe), ['', '', 'quiero arroz con pollo', 'algo rapido', 'pasta', 'hamburguesa'])
    assert.deepEqual([ing('Sal'), ing('Papa', 3), ing('Arroz', 1000, 'g'), ing('Leche', 1500, 'ml')].map(cantidadVoz), ['sal', '3 unidades de papa', 'un kilo de arroz', '1 coma 5 litros de leche'])
    for (const [accion, frases] of Object.entries({
      cocinar: ['qué hay para comer', 'qué hago de comer', 'dame ideas de comida', 'quiero hacer un sancocho', 'me ayudas a cocinar', 'tengo hambre'], favorita: ['guárdala en favoritas', 'guarda esta receta'],
      compras: ['voy a hacer mercado', 'voy al éxito', 'estoy en el supermercado qué me falta', 'lee la lista del mercado'], agregar: ['ponle leche a la lista', 'añade a la lista de compras arroz y pan'],
      falta: ['qué falta para la receta'], ingredientes: ['cuál es la receta seleccionada'], preparar: ['cómo se hace', 'dime los pasos', 'paso tres'],
    })) for (const t of frases) assert.equal(interpretar(t)?.accion, accion, t)
    // En medio de una receta se puede preguntar otra cosa, y el dinero sigue pidiendo PIN.
    assert.match(voz(await simular({ pin: '0412' }).preguntar('cuál es mi saldo', { paso: 'preparar', id: 1, n: 1 })), /PIN/)
  },
  'turno de una fecha y descanso que sigue': async () => {
    const dias = (fs, a, b) => fs.map((f) => turno(f, a, b))
    const guardados = [...dias(['2026-12-26', '2026-12-27', '2026-12-28']), ...dias(['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'], '14:00', '22:00'), ...dias(['2027-01-02', '2027-01-03', '2027-01-04'], '06:00', '18:00'), ...dias(['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'], '06:00', '14:00')]
    const s = (hoy, tono = 'formal', turnos = guardados) => {
      const x = simular({ tono, pin: '0412' }) // sigue sin pedir PIN
      x.deps.hoy = () => hoy
      x.deps.horario = async (a, b) => turnos.filter((d) => d.fecha >= a && d.fecha <= b)
      return async (t) => voz(await x.preguntar(t))
    }
    const aviso = 'Tenga en cuenta que esto no está guardado y es una estimación según su ciclo de turnos'
    const di = s('2026-12-27')
    for (const t of ['qué turno me toca el 5 de enero', 'qué turno tengo el cinco de enero', 'qué me toca el martes cinco de enero', 'y el 5 de enero'])
      assert.equal(await di(t), 'El martes 5 de enero le toca turno de 8 horas de día, de 6 de la mañana a 2 de la tarde.', t)
    assert.equal(await di('qué turno me toca el 26 de diciembre'), 'El sábado 26 de diciembre le tocó descanso.')
    assert.equal(await di('qué turno me toca el nueve de enero'), `El sábado 9 de enero le toca turno de 12 horas de noche, de 6 de la tarde a 6 de la mañana. ${aviso}.`)
    assert.match(await di('qué turno me toca el 20 de marzo'), /^El sábado 20 de marzo le toca .*estimación/)
    assert.equal(await di('qué turno me toca el 1 de diciembre'), 'No tiene horario guardado para el martes 1 de diciembre.') // los días pasados no se calculan
    assert.equal(await di('qué turno me toca el 31 de febrero'), 'Esa fecha no existe en el calendario.')
    // La burla, solo con 12 horas y en tono cercano.
    const amigo = s('2026-12-27', 'cercano')
    assert.match(await amigo('qué turno me toca el 2 de enero'), /^El sábado 2 de enero te toca turno de 12 horas de día, de 6 de la mañana a 6 de la tarde, .*baboso/)
    assert.doesNotMatch(await amigo('qué turno me toca el 5 de enero'), /baboso/)
    assert.doesNotMatch(await s('2027-01-04', 'cercano', dias(['2027-01-06'], '06:00', '18:00'))('qué turno me toca el 6 de enero'), /fin de semana/)
    // Próximo descanso: si ya está descansando, el que sigue.
    const proximo = `del sábado 16 de enero al lunes 18 de enero. ${aviso}: del sábado 16 de enero al lunes 18 de enero.`
    assert.equal(await di('cuándo es mi próximo descanso'), `Hoy está en descanso, hasta mañana lunes 28 de diciembre. El próximo es ${proximo}`)
    assert.equal(await s('2026-12-26')('cuándo descanso'), `Hoy está en descanso, hasta el lunes 28 de diciembre. El próximo es ${proximo}`)
    assert.equal(await s('2026-12-28')('cuándo descanso'), `Hoy está en descanso. El próximo es ${proximo}`)
    assert.equal(await s('2026-12-25')('cuándo descanso'), 'Su próximo descanso es mañana, sábado 26 de diciembre, hasta el lunes 28 de diciembre.')
    assert.equal(await s('2026-12-27', 'formal', dias(['2026-12-27']))('cuándo descanso'), 'Hoy está en descanso. No tiene más descansos guardados en los próximos días.')
  },
  '"mi horario" cuenta hoy, mañana y lo que sigue sin repetir días, y calcula lo que falta': async () => {
    const tarde = ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'].map((f) => turno(f, '14:00', '22:00'))
    const descanso = ['2026-12-26', '2026-12-27', '2026-12-28'].map((f) => turno(f))
    const dia12 = ['2027-01-02', '2027-01-03', '2027-01-04'].map((f) => turno(f, '06:00', '18:00'))
    const s = (turnos, hoy, tono = 'cercano') => {
      const x = simular({ tono, pin: '0412' }) // sigue sin pedir PIN
      x.deps.hoy = () => hoy
      x.deps.horario = async (a, b) => turnos.filter((d) => d.fecha >= a && d.fecha <= b)
      return async (t) => voz(await x.preguntar(t))
    }
    const todo = [...descanso, ...tarde, ...dia12]
    const T = '8 horas de tarde, de 2 de la tarde a 10 de la noche'
    const F = 'de sábado a lunes, 12 horas de día, de 6 de la mañana a 6 de la tarde'
    // El domingo: mañana es el lunes que sigue y no se vuelve a decir (así lo pidió Huber).
    assert.equal(await s(todo, '2026-12-27', 'formal')('cuál es mi horario'), `Hoy domingo y mañana lunes le toca descanso. De martes a viernes, ${T}. ${F}.`)
    const r = await s(todo, '2026-12-27')('cuál es mi horario')
    assert.match(r, /descanso, [^.]*(burro|baboso)\. De martes/)
    assert.match(r, /6 de la tarde, [^.]*baboso[^.]*\.$/)
    for (const t of ['mi horario', 'qué turno tengo hoy y mañana']) assert.equal(await s(todo, '2026-12-27')(t), r, t)
    assert.equal(await s(todo, '2026-12-28', 'formal')('mi horario'), `Hoy lunes le toca descanso. Mañana martes le toca de 2 de la tarde a 10 de la noche. De miércoles a viernes, ${T}. ${F}.`)
    assert.equal(await s(todo, '2026-12-31', 'formal')('mi horario'), `Hoy jueves y mañana viernes le toca de 2 de la tarde a 10 de la noche. ${F.replace('de', 'De')}.`)
    // El mismo chiste no sale dos veces.
    assert.equal((await s(todo, '2027-01-01')('mi horario')).match(/baboso/g).length, 1)
    // Lo que falta sale del ciclo de la app, y se dice qué días son un cálculo.
    const aviso = 'Tenga en cuenta que esto no está guardado y es una estimación según su ciclo de turnos'
    assert.equal(await s(descanso, '2026-12-27', 'formal')('mi horario'), `Hoy domingo y mañana lunes le toca descanso. De martes a viernes, ${T}. ${F}. ${aviso}: del martes 29 de diciembre al lunes 4 de enero.`)
    assert.equal(await s(todo, '2027-01-04', 'formal')('a qué hora entro mañana'), `Mañana entra a las 6 de la mañana y sale a las 2 de la tarde. ${aviso}.`)
    assert.equal(await s(todo, '2027-01-05', 'formal')('cuándo es mi próximo descanso'), `Su próximo descanso es del sábado 16 de enero al lunes 18 de enero. ${aviso}.`)
    assert.match(await s(todo, '2027-01-04', 'formal')('qué días trabajo la próxima semana'), /trabaja 5 días.*Descansa sábado y domingo\. Tenga en cuenta/)
    assert.doesNotMatch(await s(todo, '2026-12-27')('qué días trabajo esta semana'), /cálculo/) // los días pasados sin guardar no se calculan
    // Sin turnos para reconocer el ciclo, no inventa nada.
    assert.equal(await s([], '2027-02-10')('mi horario'), 'Hoy miércoles y mañana jueves no tienes turno guardado. No tienes más turnos guardados para los días que siguen.')
  },
  'pregunta de qué semana es el horario': async () => {
    const s = simular({ tono: 'cercano', pin: '0412' }) // el horario sigue sin pedir PIN
    for (const [t, dato] of [['qué días me toca trabajar', 'dias'], ['qué días descanso', 'descanso']]) {
      const r = await s.preguntar(t)
      assert.match(voz(r), /esta semana, la pasada o la próxima\?/, t)
      assert.deepEqual(r.sessionAttributes, { paso: 'semana', dato }, t)
    }
    const a = { paso: 'semana', dato: 'dias' }
    const di = async (t) => voz(await s.preguntar(t, a))
    for (const t of ['esta', 'de esta semana', 'la actual']) assert.match(await di(t), /^Esta semana, del lunes 21 de diciembre .*trabajas 5 días/, t)
    for (const t of ['la próxima', 'la que viene', 'la otra']) assert.match(await di(t), /próxima semana, del lunes 28/, t)
    assert.match(await di('mañana'), /^Mañana entras/)
    s.deps.hoy = () => '2026-12-30'
    for (const t of ['la pasada', 'de la semana anterior']) assert.match(await di(t), /^La semana pasada, del lunes 21 .*trabajaste 5 días.*Descansaste viernes/, t)
    for (const r of [await s.preguntar('ajá pues', a), await s.pedir('AMAZON.YesIntent', a), await s.pedir('AMAZON.FallbackIntent', a)]) assert.deepEqual(r.sessionAttributes, a)
    assert.match(voz(await s.preguntar('cuál es mi saldo', a)), /PIN/)
    assert.equal((await s.preguntar('gracias', a)).response.shouldEndSession, true)
    assert.match(voz(await s.preguntar('a qué hora salgo', a)), /próximos días|sales/) // otra pregunta sigue su camino
  },
  'saludo corto, ayuda solo si se pide y cierre con no, ya o gracias': async () => {
    const s = simular()
    const abrir = await atender({ request: { type: 'LaunchRequest' } }, s.deps)
    assert.equal(voz(abrir), 'Hola, soy Airi. ¿Qué desea?')
    assert.doesNotMatch(voz(await s.preguntar('qué clima hace')), /horario|quincena/)
    for (const t of ['no recuerdo', 'no me acuerdo qué puedo preguntar', 'ayuda', 'qué puedes hacer']) assert.match(voz(await s.preguntar(t)), /quién le debe.*quincena/, t)
    assert.equal(interpretar('no recuerdo cuánto debo').tema, 'deudas')
    assert.equal(interpretar('ayúdame a registrar un gasto').tema, 'registrar')
    for (const t of ['no', 'ya', 'gracias', 'no gracias', 'ya no más', 'eso es todo', 'ya gracias']) {
      const r = await s.preguntar(t)
      assert.deepEqual([voz(r), r.response.shouldEndSession], ['De acuerdo. Hasta luego.', true], t)
    }
    assert.notEqual(interpretar('ya está listo')?.tema, 'cerrar')
    // Con algo pendiente, "ya" o "gracias" nunca cuentan como un sí.
    const { sessionAttributes: mov } = await s.pedir('GastoIntent', {}, { monto: '20000', categoria: 'ropa', cuenta: 'nu', descripcion: 'no' })
    assert.match(voz(await s.preguntar('ya', mov)), /no registré nada/)
    assert.match(voz(await s.preguntar('gracias', { paso: 'permiso' })), /no envié/)
    assert.deepEqual([s.guardados, s.envios], [[], 0])
  },
  'borrar por voz: lee el movimiento, exige un sí y borra solo ese': async () => {
    const s = simular()
    const r = await s.preguntar('borra el último gasto')
    assert.equal(voz(r), 'Voy a borrar un gasto de 50000 pesos, categoría Comidas, desde Nu, del 23 de diciembre. No se puede deshacer. ¿Lo confirma?')
    const a = r.sessionAttributes
    for (const x of [await s.preguntar('ajá pues', a), await s.preguntar('borra el último ingreso', a), await s.pedir('AMAZON.FallbackIntent', a)]) assert.deepEqual(x.sessionAttributes, a)
    for (const x of [await s.pedir('AMAZON.NoIntent', a), await s.preguntar('ya', a)]) assert.match(voz(x), /no cambié nada/)
    await s.pedir('AMAZON.StopIntent', a)
    await s.pedir('AMAZON.YesIntent')
    assert.deepEqual(s.borrados, [])
    assert.match(voz(await s.pedir('AMAZON.YesIntent', a)), /borré un gasto de 50000/)
    assert.deepEqual(s.borrados, [{ id: 9, monto: 50000 }])
    s.cambio = true // lo cambiaron en la app mientras tanto
    assert.match(voz(await s.pedir('AMAZON.YesIntent', a)), /No encontré ese movimiento/)
    assert.deepEqual([s.guardados, s.cambiados], [[], []])
  },
  'borrar por voz: elige por tipo, categoría o monto, uno a la vez': async () => {
    const s = simular()
    const id = async (t) => (await s.preguntar(t)).sessionAttributes.mov?.id
    assert.equal(await id('elimina el último ingreso'), 8)
    assert.equal(await id('borra el último gasto de ropa'), 7)
    assert.equal(await id('borra el gasto de 20 mil'), 7)
    assert.equal(await id('bórralo'), 9)
    assert.match(voz(await s.preguntar('borra el gasto de 21 mil')), /No encontré/)
    for (const t of ['borra todos los gastos', 'borra los últimos gastos']) assert.match(voz(await s.preguntar(t)), /uno|un movimiento a la vez/, t)
    for (const t of ['borra la última deuda', 'borra mi horario', 'borra la meta']) assert.notEqual(interpretar(t).tema, 'corregir', t)
    // Alexa entrega el verbo y el resto por separado.
    assert.equal((await s.pedir('BorrarIntent', {}, { texto: 'el último gasto' })).sessionAttributes.mov.id, 9)
    assert.equal((await s.pedir('CorregirIntent', {}, { texto: 'el último gasto a quince mil' })).sessionAttributes.monto, 15000)
  },
  'corregir el monto por voz': async () => {
    for (const [t, n] of [['a 15 mil', 15000], ['de 30 mil a 20 mil', 20000], ['eran 20 mil no 30 mil', 20000], ['no eran 30 mil sino 20 mil', 20000], ['corrige el último gasto', null]]) assert.equal(montoNuevo(t), n, t)
    const s = simular({ tono: 'cercano' })
    let r = await s.preguntar('corrige el último gasto')
    assert.match(voz(r), /50000 pesos.*¿Cuánto era en realidad\?/)
    assert.equal((await s.preguntar('ajá pues', r.sessionAttributes)).sessionAttributes.paso, 'valor')
    assert.match(voz(await s.pedir('AMAZON.NoIntent', r.sessionAttributes)), /no cambié nada/)
    r = await s.preguntar('quince mil', r.sessionAttributes)
    assert.match(voz(r), /cambiar un gasto de 50000 pesos.*Quedaría en 15000 pesos/)
    assert.deepEqual(s.cambiados, [])
    assert.match(voz(await s.pedir('AMAZON.YesIntent', r.sessionAttributes)), /Quedó en 15000 pesos/)
    assert.deepEqual([s.cambiados, s.borrados], [[[9, 15000]], []])
    // Con PIN creado, corregir y borrar lo piden.
    const p = simular({ pin: '0412' })
    for (const x of [await p.preguntar('borra el último gasto'), await p.pedir('BorrarIntent', {}, { texto: 'el último gasto' })]) assert.equal(x.sessionAttributes.paso, 'pin')
  },
  'cierre de quincena': async () => {
    const x = (m) => ({ movimientos: 5, ganado: 1000000, gastado: 400000, ahorrado: 200000, ...m })
    const cierre = { en_curso: false, inicio: '2026-11-29', hasta: '2026-12-14', anterior_parcial: false, actual: x(), anterior: x({ gastado: 450000, ahorrado: 150000 }),
      categorias: [{ categoria: 'Comidas', actual: 300000 }, { categoria: 'Ropa', actual: 100000 }, { categoria: 'Ocio', actual: 0 }] }
    const di = async (t, c = {}, tono) => { const s = simular({ cierre: c && { ...cierre, ...c }, tono }); return [voz(await s.preguntar(t)), s.atras] }
    assert.deepEqual(await di('cómo cerró la quincena', {}, 'cercano'), ['En la quincena, del 29 de noviembre al 14 de diciembre, has ganado 1000000 pesos, gastado 400000 pesos y has ahorrado 200000 pesos. Lo que más pesa: Comidas, 300000 pesos. Ropa, 100000 pesos. Frente a la anterior, has gastado 50000 pesos menos y ahorrado 50000 pesos más.', null])
    const [hoy, atras] = await di('cómo voy en esta quincena', { en_curso: true, inicio: '2026-12-15', hasta: '2026-12-23', anterior: null, actual: x({ ahorrado: null }) })
    assert.equal(hoy, 'En esta quincena, del 15 al 23 de diciembre, ha ganado 1000000 pesos y gastado 400000 pesos. Lo que más pesa: Comidas, 300000 pesos. Ropa, 100000 pesos. Todavía no hay una quincena anterior para comparar.')
    assert.equal(atras, 0)
    assert.match((await di('cuánto gasté en comida esta quincena'))[0], /ha gastado 300000 pesos en Comidas\.$/)
    assert.match((await di('cómo me fue la quincena pasada', { anterior_parcial: true, actual: x({ ahorrado: -5000 }) }))[0], /ha sacado 5000 pesos del ahorro.*comparación es parcial/)
    assert.match((await di('cómo cerró la quincena', { actual: x({ movimientos: 0 }) }))[0], /no hay movimientos registrados/)
    assert.match((await di('cómo cerró la quincena', null))[0], /todavía no está activo/)
    assert.equal(interpretar('cuánto me van a pagar esta quincena').tema, 'nomina')
    assert.equal(interpretar('cuánto puedo gastar esta quincena').tema, 'disponible')
  },
  'día sin definir se dice': async () => {
    const s = simular()
    s.deps.horario = async () => [turno('2026-12-22', '06:00', '14:00'), turno('2026-12-23')]
    assert.equal(voz(await s.preguntar('qué días trabajo esta semana')), 'Esta semana, del lunes 21 de diciembre al domingo 27 de diciembre, trabaja 1 día, 8 horas en total: martes, de 6 de la mañana a 2 de la tarde. Descansa miércoles. Sin definir: lunes, jueves, viernes, sábado y domingo.')
  },
  'pago estimado y horas extra': async () => {
    const s = simular()
    const di = async (t) => voz(await s.preguntar(t))
    // Extras de la 1.ª quincena: 2 h + 1 h diurnas = 3 × 10.000 × 1,25 = 37.500; neto = 1.087.500 − 8 %. La de noviembre y la del 17 no entran.
    assert.equal(await di('cuánto me van a pagar esta quincena'), 'Para el pago del 31 de diciembre le llegarían unos 1001000 pesos, ya con descuentos. Incluye 3 horas extra y 37500 pesos por extras y recargos de la primera quincena de diciembre. Es una estimación, no es liquidación oficial.')
    assert.deepEqual(s.rangoTurnos, ['2026-11-30', '2027-01-04'])
    assert.equal(await di('cuántas horas extras he hecho'), 'En esta quincena lleva 1 hora extra, que se pagarían el 15 de enero. Para el pago del 31 de diciembre cuentan las de la primera quincena de diciembre: 3 horas extra.')
    assert.match(await di('cuántas horas he trabajado'), /lleva 9 horas trabajadas, 1 hora extra/)
    assert.match(voz(await simular({ nomina: { ...NOMINA, parametros: [] } }).preguntar('cuánto me llega de quincena')), /falta el salario/)
    s.deps.hoy = () => '2027-01-20' // sin turnos marcados
    assert.match(await di('cuánto me llega de quincena'), /pago del 31 de enero .*No hay turnos marcados en la primera quincena de enero/)
  },
  'plan de ahorro, comidas y libre': async () => {
    const plan = { proximo_pago: '2026-12-31', dias: 9, cuenta_ahorro: { nombre: 'Nu', saldo: 1 }, ahorro: 200000, ya_ahorrado: 0, desde: [{ nombre: 'Banco A', monto: 200000 }],
      comida: { categoria: 'Comidas', tope: 400000, gastado: 220000, queda_mes: 180000, para_gastar: 180000, por_dia: 20000 }, libre: 205000, faltante: 0 }
    const di = async (t, cambios = {}, tono) => voz(await simular({ plan: cambios && { ...plan, ...cambios }, tono }).preguntar(t))
    assert.equal(await di('cuánto puedo ahorrar', {}, 'cercano'), 'Puedes pasar 200000 pesos a Nu desde Banco A. Te quedarían 180000 pesos para Comidas y 205000 pesos libres hasta el pago del 31 de diciembre. Es una recomendación, no he movido nada.')
    assert.match(await di('cuánto puedo ahorrar', { desde: [{ nombre: 'Banco A', monto: 150000 }, { nombre: 'Efectivo', monto: 50000 }] }), /a Nu: 150000 pesos desde Banco A y 50000 pesos desde Efectivo\./)
    assert.match(await di('cuánto paso a nu', { ahorro: 0, ya_ahorrado: 90000, desde: [] }), /ya ha pasado 90000 pesos a Nu, no hace falta/)
    assert.match(await di('cuánto paso a nu', { ahorro: 0 }), /no sobra plata para pasar a Nu/)
    assert.match(await di('cuánto puedo ahorrar', { cuenta_ahorro: null, ahorro: 0 }), /elegir la cuenta de ahorro/)
    for (const t of ['cuánto puedo gastar en comidas', 'cuánto puedo gastar en comida al día', 'cuánto me queda para comer'])
      assert.equal(await di(t), 'Para Comidas tiene 180000 pesos hasta el pago del 31 de diciembre, unos 20000 pesos por día.', t)
    assert.match(await di('cuánto puedo gastar en comidas', { comida: { categoria: 'Comidas', tope: null } }), /no tiene presupuesto/)
    assert.match(await di('cuánto puedo gastar en comidas', { comida: { ...plan.comida, para_gastar: 0 } }), /No queda plata para Comidas/)
    assert.equal(await di('cuánto me queda libre'), 'Hasta el pago del 31 de diciembre le quedan 205000 pesos libres, ya apartando lo que falta por pagar, 180000 pesos para Comidas y 200000 pesos para el ahorro.')
    for (const t of ['cuánto me queda libre', 'cuánto puedo ahorrar']) assert.match(await di(t, { faltante: 30000, ahorro: 0, libre: 0 }), /faltan 30000 pesos/)
    assert.match(await di('cuánto me queda para ropa'), /Ropa: .*por encima del tope/)
    assert.equal(await di('cuánto me queda en efectivo'), 'Efectivo: menos 100000 pesos.')
    // Sin la migración del plan, sigue como antes.
    assert.match(await di('cuánto me queda libre', null), /1200000 pesos disponibles/)
    assert.match(await di('cuánto puedo ahorrar', null), /todavía no está activo/)
    assert.match(voz(await simular({ pin: '0412', plan }).preguntar('cuánto puedo ahorrar')), /PIN/)
  },
  'PIN dictado': () => {
    for (const [t, p] of [['1234', '1234'], ['0412', '0412'], ['1 2 3 4', '1234'], ['uno dos tres cuatro', '1234'], ['mi pin es cero cuatro uno dos', '0412'], ['doce treinta y cuatro', '1234'],
      ['mil doscientos treinta y cuatro', '1234'], ['veinte veinte', '2020'], ['uno dos tres', null], ['12345', null], ['quién me debe', null], ['', null]]) assert.equal(pinDictado(t), p, t)
  },
  'PIN: sin él no dice cifras ni registra, por ninguna intención': async () => {
    for (const i of ['SaldoIntent', 'CuentasIntent', 'GastoIntent', 'IngresoIntent', 'AnalisisIntent', 'UltimoAnalisisIntent', 'AMAZON.YesIntent']) {
      const r = await simular({ pin: '0412' }).pedir(i)
      assert.match(voz(r), /necesito su PIN/, i)
      assert.equal(r.response.directives[0].slotToElicit, 'pin')
    }
    for (const t of ['quién me debe', 'cuánto tengo', 'gasté veinte mil en comida', 'cuánto me llega de quincena', 'cuántas horas extras llevo', 'dame un resumen'])
      assert.match(voz(await simular({ pin: '0412' }).preguntar(t)), /necesito su PIN/, t)
    const s = simular({ pin: '0412' })
    await s.pedir('AMAZON.YesIntent', { paso: 'registrar', mov: {}, texto: '' })
    await s.pedir('AMAZON.YesIntent', { paso: 'permiso' })
    assert.deepEqual([s.guardados, s.envios], [[], 0])
  },
  'PIN: el horario y la ayuda no lo piden': async () => {
    const s = simular({ pin: '0412' })
    assert.match(voz(await s.preguntar('cuándo descanso')), /próximo descanso/)
    for (const i of ['AMAZON.HelpIntent', 'AMAZON.StopIntent', 'AMAZON.CancelIntent', 'AMAZON.FallbackIntent']) assert.doesNotMatch(voz(await s.pedir(i)), /PIN/, i)
  },
  'PIN: correcto responde lo que se preguntó y no lo vuelve a pedir en la conversación': async () => {
    const s = simular({ pin: '0412' })
    let r = await s.preguntar('gasté veinte mil en comida con nu')
    r = await s.pedir('PinIntent', r.sessionAttributes, { pin: '0412' })
    r = await s.preguntar('ninguna', r.sessionAttributes)
    assert.match(voz(r), /un gasto de 20000 pesos.*¿Lo confirma/)
    r = await s.pedir('AMAZON.YesIntent', r.sessionAttributes)
    assert.equal(s.guardados.length, 1)
    // Dicho como texto libre y con la conversación abierta.
    const abierta = (nombre, attributes, texto) => atender({ request: { type: 'IntentRequest', intent: { name: nombre, slots: texto ? { texto: { name: 'texto', value: texto } } : {} } }, session: { new: false, attributes } }, s.deps)
    r = await abierta('SaldoIntent', {})
    r = await abierta('PreguntaIntent', r.sessionAttributes, 'cero cuatro uno dos')
    assert.match(voz(r), /saldo total es 1500000/)
    assert.deepEqual(r.sessionAttributes, { pinOk: true })
    r = await abierta('PreguntaIntent', r.sessionAttributes, 'quién me debe')
    assert.match(voz(r), /Juan Pérez/)
    r = await abierta('GastoIntent', r.sessionAttributes)
    assert.equal(r.sessionAttributes.pinOk, true)
    r = await s.pedir('PinIntent', r.sessionAttributes, { pin: '5000' }) // el monto, no el PIN
    assert.equal(r.sessionAttributes.dichos.monto, '5000')
    assert.deepEqual(s.verificados, ['0412', '0412'])
  },
  'PIN: incorrecto, confuso, bloqueado o cancelado': async () => {
    const s = simular({ pin: '0412' })
    let { sessionAttributes: a } = await s.pedir('SaldoIntent')
    let r = await s.preguntar('ajá pues', a)
    assert.match(voz(r), /No le entendí el PIN/)
    assert.deepEqual(s.verificados, []) // no gasta un intento
    assert.match(voz(await s.pedir('AMAZON.NoIntent', a)), /De acuerdo/)
    assert.match(voz(await s.preguntar('cuándo descanso', a)), /próximo descanso/)
    for (const x of [/no es correcto/, /no es correcto/, /bloqueado/]) {
      r = await s.pedir('PinIntent', a, { pin: '1111' })
      assert.match(voz(r), x)
      assert.doesNotMatch(voz(r), /1500000/)
    }
    assert.equal(r.response.shouldEndSession, true)
    assert.match(voz(await s.pedir('SaldoIntent')), /bloqueado/)
    s.deps.estadoPin = async () => { throw new Error('sin conexión') }
    await assert.rejects(s.pedir('SaldoIntent'))
  },
  'cálculos del horario en la app': () => {
    assert.equal(lunesDe('2026-12-27'), '2026-12-21')
    assert.deepEqual([semanaDe('2026-12-30')[0], semanaDe('2026-12-30')[6]], ['2026-12-28', '2027-01-03'])
    assert.equal(minutosTurno(HORARIO[0]), 480)
    assert.equal(minutosTurno(HORARIO[5]), 480)
    assert.equal(cruzaMedianoche(HORARIO[5]), true)
    assert.equal(minutosTurno(HORARIO[4]), 0)
    assert.equal(minutosTurno({ entrada: '22:00', salida: '06:00' }), 480)
    // 10 p. m. a 6 p. m. (20 h): se propone 6 a. m. como salida, o 10 a. m. como entrada
    assert.deepEqual(corregirTurno({ entrada: '22:00', salida: '18:00' }).map((o) => [o.entrada, o.salida]), [['22:00', '06:00'], ['10:00', '18:00']])
    assert.deepEqual(corregirTurno({ entrada: '18:00', salida: '07:00' }), []) // 13 h es un turno real
    assert.equal(moverHorario(HORARIO, 7)[6].fecha, '2027-01-03')
    assert.equal(proximoTurno(HORARIO, '2026-12-23', '15:00').fecha, '2026-12-24')
    assert.equal(proximoTurno(HORARIO, '2026-12-27', '05:00').fecha, '2026-12-26') // sigue en el turno de la noche
    assert.equal(proximoTurno(HORARIO, '2026-12-27', '07:00'), null)
  },
  'semana por bloques con descansos': async () => {
    const semana = semanaDe('2026-12-28')
    const bloques = [{ dias: semana.slice(1, 5), entrada: '06:00', salida: '14:00' }, { dias: [semana[5]], entrada: '22:00', salida: '06:00' }]
    const libres = (filas) => filas.filter((d) => d.libre).map((d) => d.fecha)
    const filas = armarSemana(semana, bloques, [], true)
    assert.equal(filas.length, 7)
    assert.deepEqual(libres(filas), [semana[0], semana[6]])
    assert.deepEqual(filas[5], { fecha: semana[5], libre: false, entrada: '22:00', salida: '06:00' })
    assert.equal(armarSemana(semana, bloques, [], false).length, 5) // lo vacío queda sin definir
    // Un turno ya guardado fuera de los bloques se respeta; uno dentro se reemplaza.
    const conDomingo = armarSemana(semana, bloques, [turno(semana[6], '08:00', '12:00'), turno(semana[1], '08:00', '12:00')], true)
    assert.deepEqual(libres(conDomingo), [semana[0]])
    assert.ok(!conDomingo.some((d) => d.fecha === semana[6]))
    assert.equal(conDomingo.find((d) => d.fecha === semana[1]).entrada, '06:00')
    assert.equal(proximoDescanso(filas, semana[1]).fecha, semana[6])
    assert.equal(proximoDescanso(filas, semana[0]).fecha, semana[0])
    // Alexa lee esos mismos días, sin cambios en la función.
    const v = { tienes: 'tienes', descansas: 'descansas', entras: 'entras', sales: 'sales' }
    const deps = { hoy: () => semana[0], hora: () => '09:00', horario: async (a, b) => filas.filter((d) => d.fecha >= a && d.fecha <= b) }
    assert.equal(await responder({ tema: 'horario', dato: 'descanso' }, 'qué días descanso', deps, v), 'Esta semana, del lunes 28 de diciembre al domingo 3 de enero, descansas lunes y domingo.')
  },
  'pregunta libre: pedir consejo exige permiso y una frase suelta no lo da': async () => {
    const s = simular()
    assert.deepEqual((await s.preguntar('dame un consejo')).sessionAttributes, { paso: 'periodo' })
    const r = await s.preguntar('dame un consejo de los últimos seis meses')
    assert.deepEqual(r.sessionAttributes, { paso: 'permiso', meses: 6 })
    assert.match(voz(await s.preguntar('pues no sé', r.sessionAttributes)), /¿Autoriza/)
    assert.equal(s.envios, 0)
  },
  'registro dictado de corrido y respuestas como texto libre': async () => {
    const s = simular()
    const d = await s.preguntar('gasté veinte mil en comida con nu')
    assert.equal(d.sessionAttributes.slot, 'descripcion')
    const r = await s.preguntar('ninguna', d.sessionAttributes)
    assert.deepEqual(r.sessionAttributes.mov, { tipo: 'egreso', monto: 20000, categoria_id: 10, cuenta_id: 2 })
    let p = await s.preguntar('quiero agregar un gasto')
    for (const [dato, sigue] of [['quince mil', 'categoria'], ['ropa', 'descripcion'], ['camisa azul', 'cuenta']]) {
      p = await s.preguntar(dato, p.sessionAttributes)
      assert.equal(p.response.directives[0].slotToElicit, sigue)
      assert.equal(p.response.directives[0].updatedIntent.name, 'GastoIntent')
    }
    assert.match(voz(await s.preguntar('cuál es mi saldo', p.sessionAttributes)), /saldo total/)
    p = await s.preguntar('nu', p.sessionAttributes)
    assert.deepEqual(p.sessionAttributes.mov, { tipo: 'egreso', monto: 15000, categoria_id: 11, cuenta_id: 2, descripcion: 'Camisa azul' })
    assert.match(voz(await s.preguntar('ajá pues', p.sessionAttributes)), /¿Lo confirma/)
    assert.deepEqual(s.guardados, [])
  },
  'en una conversación abierta se puede seguir preguntando': async () => {
    const s = simular()
    const r = await atender({ request: { type: 'IntentRequest', intent: { name: 'SaldoIntent' } }, session: { new: false } }, s.deps)
    assert.equal(r.response.shouldEndSession, false)
    assert.match(voz(r), /¿Desea algo más\?$/)
  },
  'IA: solo entra cuando las reglas no entienden, y solo recibe el texto': async () => {
    const s = simular()
    for (const t of ['cuánto debo en total', 'cuál es mi saldo', 'nu', 'y en nu', 'gracias', 'cuánto gasté este mes', 'borra el último gasto']) await s.preguntar(t)
    assert.deepEqual(s.aIA, [])
    s.ia = { pregunta: 'cuánto gasté en comida este mes', nombre: 'comida' }
    const r = await s.preguntar('cuánto me he bajado en empanadas')
    assert.deepEqual(s.aIA, ['cuánto me he bajado en empanadas'])
    assert.equal(voz(r), 'Le entendí: cuánto gasté en comida este mes. Este mes ha gastado 30000 pesos en Comidas.')
  },
  'IA: cada pregunta de su lista la responde la app con una consulta': async () => {
    const datos = { cuenta: 'nu', periodo: 'este mes', categoría: 'comida', persona: 'Juan', meta: 'viaje', día: 'mañana', fecha: '5 de enero' }
    for (const f of FRASES) {
      const s = simular()
      s.ia = { pregunta: f.replace(/{(.+?)}/g, (_, k) => datos[k]), nombre: null }
      assert.ok(leerInterpretacion(JSON.stringify(s.ia)), f)
      assert.doesNotMatch(voz(await s.preguntar('bla bla bla')), /No le entendí|undefined|NaN/, f)
      assert.deepEqual([s.guardados, s.borrados, s.cambiados, s.envios], [[], [], [], 0])
    }
    assert.ok(FRASES.every((f) => SISTEMA.includes(f)))
  },
  'IA: no puede registrar, corregir ni inventar': async () => {
    for (const ia of [null, 'no es json', '[]', { pregunta: null }, { pregunta: 5 }, { pregunta: 'registra un gasto de 20 mil pesos' }, { pregunta: 'borra el último gasto' }, { pregunta: 'cuánto tengo en {cuenta}' }, { pregunta: 'Tienes 500 mil millones de amigos' }, { pregunta: 'gracias' }]) {
      const s = simular()
      s.ia = ia
      const r = await s.preguntar('bla bla bla')
      assert.match(voz(r), /^No le entendí/, JSON.stringify(ia))
      assert.deepEqual([s.guardados, s.borrados, s.cambiados], [[], [], []])
    }
    // Un nombre que no existe no se contesta con el total.
    const s = simular()
    s.ia = { pregunta: 'cuánto gasté en mascotas este mes', nombre: 'mascotas' }
    assert.equal(voz(await s.preguntar('cuánto se comió el perro')), 'No encontré mascotas entre sus categorías. ¿Me lo repite?')
    // Un análisis pedido así también necesita permiso.
    s.ia = { pregunta: 'hazme un análisis', nombre: null }
    const r = await s.preguntar('échale un ojo a mis cuentos')
    assert.match(voz(r), /¿Del último mes/)
    assert.match(voz(await s.preguntar('de los últimos tres meses', r.sessionAttributes)), /¿Autoriza este envío/)
    assert.equal(s.envios, 0)
  },
  'IA: nunca recibe un PIN, claves ni respuestas a medias': async () => {
    for (const t of ['1234', 'uno dos tres cuatro', 'es el uno dos tres cuatro', 'mi pin es 99', 'la clave del wifi', 'hola', 'a '.repeat(150)]) assert.equal(sePuedeEnviar(t), false, t)
    const s = simular({ pin: '0412' })
    await s.pedir('PinIntent', {}, { pin: '0412' })
    const p = await s.preguntar('cuál es mi saldo')
    await s.preguntar('cero cuatro doce', p.sessionAttributes)
    await s.preguntar('bla bla bla', p.sessionAttributes)
    for (const paso of ['permiso', 'registrar', 'borrar', 'semana', 'deuda', 'escuchar']) await simular().preguntar('bla bla bla', { paso, direccion: 'debo', mov: {}, texto: '' }).catch(() => {})
    assert.deepEqual(s.aIA, [])
  },
  'IA: lo que interpreta también pide el PIN, una sola consulta': async () => {
    const s = simular({ pin: '0412' })
    s.ia = { pregunta: 'cuánto tengo en nu', nombre: 'nu' }
    s.deps.resumen = async () => ({ ...RESUMEN, cuentas: [{ nombre: 'Nu', saldo: 7 }] })
    let r = await s.preguntar('cómo anda la morada')
    assert.match(voz(r), /PIN/)
    r = await s.pedir('PinIntent', r.sessionAttributes, { pin: '0412' })
    assert.equal(voz(r), 'Le entendí: cuánto tengo en nu. Nu: 7 pesos.')
    assert.equal(s.aIA.length, 1)
    // El nombre suelto de una cuenta tampoco dice el saldo sin PIN.
    assert.match(voz(await s.preguntar('nu')), /PIN/)
    // Con el PIN ya dado, no se vuelve a pedir después de un "no encontré".
    s.ia = { pregunta: 'cuánto le debo a Zoe', nombre: 'Zoe' }
    assert.deepEqual((await s.preguntar('qué onda con lo de Zoe', { pinOk: true })).sessionAttributes, { pinOk: true })
  },
  'cada intención del modelo tiene respuesta': async () => {
    const m = JSON.parse(readFileSync(new URL('../supabase/functions/alexa/modelo.es.json', import.meta.url)))
    for (const i of m.interactionModel.languageModel.intents) {
      if (['AMAZON.FallbackIntent', 'PreguntaIntent', 'PinIntent'].includes(i.name)) continue
      assert.doesNotMatch(voz(await simular().pedir(i.name)), /No le entendí/, i.name)
    }
  },
}

let fallas = 0
for (const [nombre, prueba] of Object.entries(casos)) {
  try { await prueba(); console.log('OK    ', nombre) } catch (e) { fallas++; console.log('FALLA ', nombre, '\n', e.message) }
}
console.log(`${Object.keys(casos).length - fallas}/${Object.keys(casos).length}`)
process.exitCode = fallas ? 1 : 0
