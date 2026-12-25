// Pruebas de la skill de Alexa con datos simulados: npm run test:alexa
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { anonimizar, atender, autorizada, MAX_ENVIOS_DIA, buscar, paraVoz, pesos, textos } from '../supabase/functions/alexa/logica.js'

const RESUMEN = {
  hoy: '2026-12-23', saldo_total: 1500000, fijos_pendientes: 300000, saldo_libre: 1200000, gasto_diario: 40000,
  cuentas: [{ nombre: 'Banco A', saldo: 1600000 }, { nombre: 'Efectivo', saldo: -100000 }],
  topes: [{ id: 1, categoria: 'Mercado', tope: 500000, gastado: 200000 }],
}

// Simula la base y un DeepSeek que tarda `demora` ms, con un reloj falso.
function simular({ demora = 1000, falla = false, enviados = 0, filas = [], tono = 'formal', fallaRegistro = false } = {}) {
  let reloj = Date.parse('2026-12-23T22:00:00Z')
  const s = { filas, envios: 0, tonoEnviado: null, guardados: [] }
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
    registrar: async (m) => { if (fallaRegistro) throw new Error('simulado'); s.guardados.push(m) },
    resumen: async () => RESUMEN,
    datosIA: async () => ({ saldo_total: 1 }),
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
    assert.equal(voz(await simular().pedir('CuentasIntent')), 'Banco A: 1600000 pesos. Efectivo: menos 100000 pesos.'),
  'pedir análisis pregunta y no envía': async () => {
    const s = simular()
    const r = await s.pedir('AnalisisIntent')
    assert.match(voz(r), /¿Autoriza este envío\?/)
    assert.deepEqual(r.sessionAttributes, { paso: 'permiso' })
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
      const r = await s.pedir('AnalisisIntent')
      assert.match(voz(r), /DeepSeek (tus|sus) totales de los últimos 3 meses por categoría, (tu|su) saldo, topes, metas y deudas, sin nombres de personas ni descripciones\. ¿.*autoriza/i)
      assert.deepEqual(r.sessionAttributes, { paso: 'permiso' })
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
    const r = await s.pedir('GastoIntent', {}, { monto: '20000', categoria: 'comida', cuenta: 'nu' })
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
    assert.equal(await pide({ monto: '5000', categoria: 'ropa' }), 'cuenta')
    assert.equal(await pide({ monto: '5000', categoria: 'ropa', cuenta: 'otro banco' }), 'cuenta')
    assert.equal(await pide({ monto: '5000', categoria: 'ropa', cuenta: 'banco a' }), undefined)
    assert.deepEqual(s.guardados, [])
  },
  'ingreso y sin categoría': async () => {
    const s = simular({ tono: 'cercano' })
    const r = await s.pedir('IngresoIntent', {}, { monto: '900000', categoria: 'nomina', cuenta: 'la cuenta nu' })
    assert.match(voz(r), /ingreso de 900000 pesos, categoría Nómina, en Nu/)
    assert.equal(r.sessionAttributes.mov.tipo, 'ingreso')
    assert.equal((await s.pedir('GastoIntent', {}, { monto: '1000', categoria: 'sin categoría', cuenta: 'nu' })).sessionAttributes.mov.categoria_id, null)
  },
  'movimiento: decir no o algo confuso no guarda': async () => {
    const s = simular()
    const { sessionAttributes: a } = await s.pedir('GastoIntent', {}, { monto: '20000', categoria: 'ropa', cuenta: 'nu' })
    assert.match(voz(await s.pedir('AMAZON.NoIntent', a)), /no registré nada/)
    const otra = await s.pedir('AMAZON.FallbackIntent', a)
    assert.match(voz(otra), /¿Lo confirma\?/)
    assert.deepEqual(otra.sessionAttributes, a)
    await s.pedir('AMAZON.StopIntent', a)
    assert.deepEqual(s.guardados, [])
  },
  'si la base falla no dice que quedó guardado': async () => {
    const s = simular({ fallaRegistro: true })
    const { sessionAttributes: a } = await s.pedir('GastoIntent', {}, { monto: '20000', categoria: 'ropa', cuenta: 'nu' })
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
  'cada intención del modelo tiene respuesta': async () => {
    const m = JSON.parse(readFileSync(new URL('../supabase/functions/alexa/modelo.es.json', import.meta.url)))
    for (const i of m.interactionModel.languageModel.intents) {
      if (i.name === 'AMAZON.FallbackIntent') continue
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
