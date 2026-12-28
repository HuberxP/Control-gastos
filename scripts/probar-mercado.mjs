// Pruebas de despensa, recetas y precios con datos simulados: node scripts/probar-mercado.mjs
// No llama a DeepSeek ni a Supabase: fetch está simulado.
import assert from 'node:assert/strict'
import { aBase, clave, compararReceta, faltanFavoritas, opciones, porAgregar, totalMercado, ultimasConsultas, verCantidad } from '../src/lib/mercado.js'
import { manejarMercado } from '../server/mercado.js'
import { FRASES_JUSTO, FRASES_SIN_TIEMPO, alcanzaTiempo, antesDelTurno, duracion, fraseSinTiempo, haceDias, marcarPaso, preparadaHace } from '../src/lib/cocina.js'
import { ajustarReceta, pedirRecetas } from '../server/recetas.js'

const env = (k) => ({ SUPABASE_URL: 'https://base.prueba', SUPABASE_PUBLISHABLE_KEY: 'k', DEEPSEEK_API_KEY: 'secreta' })[k]
let enviado
const simular = (mensaje, { propietario = true, estado = 200 } = {}) => {
  enviado = null
  globalThis.fetch = async (url, o) => {
    if (String(url).includes('es_propietario')) return Response.json(propietario)
    enviado = JSON.parse(o.body)
    if (mensaje instanceof Error) throw mensaje
    return estado === 200 ? Response.json({ choices: [{ message: mensaje }], usage: { total_tokens: 1 } }) : new Response('falla', { status: estado })
  }
}
const llamar = async (cuerpo, token = 'x') => {
  const r = await manejarMercado(new Request('https://app.prueba/api/mercado', { method: 'POST', headers: token ? { authorization: `Bearer ${token}` } : {}, body: JSON.stringify(cuerpo) }), env)
  return [r.status, await r.json()]
}
const receta = (extra) => ({ nombre: 'Arroz con huevo', minutos: 20, porciones: 2, ingredientes: [{ nombre: 'Arroz', cantidad: 200, unidad: 'g' }], pasos: ['Cocinar'], ...extra })
const url = 'https://www.exito.com/arroz-500g/p'
const oferta = (extra) => ({ producto: 'Arroz', tienda: 'Éxito', presentacion: 'Bolsa 500 g', contenido: 500, unidad: 'g', precio: 2500, url, ...extra })
const busqueda = { server_tool_calls: [{ index: 0, calls: [{ kind: 'web_search', sources: [{ url: 'https://exito.com/arroz-500g/p/' }] }] }] }

const casos = {
  'convierte lo escrito: vacío es sin medir y cero es agotado': () => {
    assert.deepEqual([['1,5', 'kg'], ['2', 'lb'], ['', 'l'], [' 0 ', 'unidad'], ['0.5', 'l']].map(([t, m]) => aBase(t, m)), [
      { cantidad: 1500, unidad: 'g' }, { cantidad: 1000, unidad: 'g' }, { cantidad: null, unidad: 'ml' }, { cantidad: 0, unidad: 'unidad' }, { cantidad: 500, unidad: 'ml' }])
    assert.deepEqual(['-1', 'dos', '1.2.3'].map((t) => aBase(t, 'g')), [null, null, null])
  },
  'lo agotado cuenta como faltante completo': () => {
    const r = compararReceta([{ nombre: 'Leche', cantidad: 200, unidad: 'ml', seccion: 'otros' }, { nombre: 'Sal', cantidad: null, unidad: 'unidad' }], [{ nombre: 'Leche', cantidad: 0, unidad: 'unidad', seccion: 'nevera' }, { nombre: 'Sal', cantidad: 0, unidad: 'g' }])
    assert.deepEqual(r.map((i) => [i.estado, i.falta]), [['falta', 200], ['falta', null]])
    assert.equal(r[0].seccion, 'nevera')
  },
  'muestra cantidades': () => {
    assert.deepEqual([[1500, 'g'], [1, 'unidad'], [250, 'ml'], [null, 'g']].map(([cantidad, unidad]) => verCantidad({ cantidad, unidad })), ['1,5 kg', '1 unidad', '250 ml', ''])
  },
  'compara la receta con la despensa': () => {
    const casa = [{ nombre: 'Plátano', cantidad: 2, unidad: 'unidad' }, { nombre: 'Arroz', cantidad: 100, unidad: 'g' }, { nombre: 'Sal', cantidad: null, unidad: 'unidad' }, { nombre: 'Tomate', cantidad: 3, unidad: 'unidad' }]
    const r = compararReceta([{ nombre: 'platano', cantidad: 2, unidad: 'unidad' }, { nombre: 'Arroz', cantidad: 300, unidad: 'g' }, { nombre: 'Sal', cantidad: 5, unidad: 'g' }, { nombre: 'Tomate', cantidad: 200, unidad: 'g' }, { nombre: 'Queso', cantidad: 50, unidad: 'g' }, { nombre: 'Sal', cantidad: null, unidad: 'unidad' }], casa)
    assert.deepEqual(r.map((i) => [i.estado, i.falta]), [['hay', undefined], ['falta', 200], ['revisar', undefined], ['revisar', undefined], ['falta', 50], ['hay', undefined]])
  },
  'reutiliza precios de menos de 7 días y separa por ciudad': () => {
    const c = (dias, ciudad, resultados = []) => ({ clave: 'arroz', ciudad, resultados, consultado: new Date(Date.now() - dias * 864e5).toISOString() })
    assert.equal(ultimasConsultas([c(6, 'cali'), c(20, 'cali')], ' Cali').arroz.vigente, true)
    assert.ok(ultimasConsultas([c(6, 'cali'), c(20, 'cali')], 'Cali').arroz.anterior)
    assert.equal(ultimasConsultas([c(8, 'cali')], 'Cali').arroz.vigente, false)
    assert.deepEqual(ultimasConsultas([c(1, 'cali')], 'Medellín'), {})
  },
  'calcula paquetes, costo, cambio y total': () => {
    const consulta = { resultados: [oferta({ precio: 3000 }), oferta({ contenido: 1000, precio: 5000, url: 'https://x.co/2' }), oferta({ contenido: null, unidad: null, precio: 900, url: 'https://x.co/3' })], anterior: { resultados: [oferta()] } }
    const o = opciones({ cantidad: 800, unidad: 'g' }, consulta)
    assert.deepEqual(o.map((x) => [x.paquetes, x.costo]), [[1, 5000], [2, 6000], [1, 900]])
    assert.equal(o[1].cambio, 500)
    assert.deepEqual(totalMercado([{ nombre: 'Arroz', cantidad: 800, unidad: 'g' }, { nombre: 'Sal' }], { arroz: consulta }), { total: 5000, con: 1, sin: 1 })
  },
  'dice qué falta para las favoritas y no repite lo que ya está en la lista': () => {
    const r = (nombre, favorita, ...ing) => ({ nombre, favorita, datos: { ingredientes: ing.map((n) => ({ nombre: n, cantidad: 100, unidad: 'g', seccion: 'otros' })) } })
    const recetas = [r('Arepas', true, 'Harina', 'Queso'), r('Pasta', true, 'Pasta'), r('Sopa', false, 'Papa'), r('Arroz', true, 'Arroz')]
    const f = faltanFavoritas(recetas, [{ nombre: 'Harina', cantidad: 40, unidad: 'g' }, { nombre: 'Arroz', cantidad: 500, unidad: 'g' }], [{ nombre: 'pasta', comprado: false }, { nombre: 'Queso', comprado: true }])
    assert.deepEqual(f.map((x) => [x.receta.nombre, x.faltan]), [['Arepas', [{ nombre: 'Harina', cantidad: 60, unidad: 'g', seccion: 'otros', para: 'Arepas' }, { nombre: 'Queso', cantidad: 100, unidad: 'g', seccion: 'otros', para: 'Arepas' }]]])
  },
  'pedido desde Alexa: una sola receta, con antojo y sin despensa': async () => {
    simular({ content: JSON.stringify({ recetas: [receta(), receta({ nombre: 'Otra' })] }) })
    const j = await pedirRecetas({ apiKey: 'k', espera: 6000, cuantas: 1, modo: 'libre', hay: [], antojo: 'pasta' })
    assert.equal(j.recetas.length, 1)
    assert.match(enviado.messages[0].content, /exactamente 1 receta/)
    assert.equal(enviado.model, 'deepseek-flash')
    await assert.rejects(pedirRecetas({ apiKey: 'k', hay: [] }), /despensa/)
  },
  'elegir otra vez no repite lo que ya está en la lista para esa receta': () => {
    const r = { nombre: 'Arepas', datos: { ingredientes: [{ nombre: 'Queso', cantidad: 100, unidad: 'g' }, { nombre: 'Harina', cantidad: 200, unidad: 'g' }] } }
    const lista = [{ nombre: 'queso', comprado: false, para: 'Pasta, Arepas' }, { nombre: 'Harina', comprado: false, para: 'Pan' }]
    assert.deepEqual(porAgregar(r, [], lista).map((i) => i.nombre), ['Harina'])
    assert.equal(porAgregar(r, [], [{ ...lista[0], comprado: true }]).length, 2)
  },
  'marca pasos y dice por dónde va': () => {
    const r = (hechos) => ({ hechos, datos: { pasos: ['a', 'b', 'c', 'd'] } })
    assert.deepEqual(marcarPaso(r([]), 1), { hechos: [1], paso: 2 })
    assert.deepEqual(marcarPaso(r([2, 3]), 1), { hechos: [1, 2, 3], paso: 4 })
    assert.deepEqual(marcarPaso(r([1, 2]), 2, false), { hechos: [1], paso: 2 })
    assert.deepEqual(marcarPaso(r([1, 2, 3]), 4), { hechos: [1, 2, 3, 4], paso: 4 })
    assert.deepEqual(marcarPaso({ datos: r().datos }, 1), { hechos: [1], paso: 2 })
  },
  'sabe hace cuánto se preparó, por nombre': () => {
    const h = [{ nombre: 'Sopa de Plátano', fecha: '2026-12-20' }, { nombre: 'sopa de platano', fecha: '2026-12-27' }]
    assert.deepEqual([preparadaHace('Sopa de plátano', h, '2026-12-28'), preparadaHace('Arroz', h, '2026-12-28')], [1, null])
    assert.deepEqual([0, 1, 5].map(haceDias), ['hoy', 'ayer', 'hace 5 días'])
  },
  'tiempo antes del turno, también de noche y en descanso': () => {
    const t = (fecha, entrada, salida) => ({ fecha, libre: !entrada, entrada: entrada ?? null, salida: salida ?? null })
    const f = (filas, hora) => antesDelTurno(filas, '2026-12-28', hora)
    assert.deepEqual(f([t('2026-12-28', '14:00:00', '22:00:00')], '12:30'), { libres: 90, entrada: '14:00' })
    assert.equal(f([t('2026-12-28', '14:00', '22:00')], '15:00'), null) // en turno
    assert.equal(f([t('2026-12-27', '22:00', '06:00'), t('2026-12-28', '22:00', '06:00')], '05:00'), null) // en turno desde ayer
    assert.deepEqual(f([t('2026-12-28'), t('2026-12-29', '06:00', '14:00')], '21:00'), { libres: 540, entrada: '06:00' })
    assert.equal(f([t('2026-12-28'), t('2026-12-29', '14:00', '22:00')], '09:00'), null)
    assert.equal(f([], '09:00'), null)
    assert.deepEqual([45, 46, null].map((m) => alcanzaTiempo(m, { libres: 90 })), [true, false, null])
    assert.equal(alcanzaTiempo(30, null), null)
  },
  'las frases rotan y siempre se leen completas': () => {
    const v = FRASES_SIN_TIEMPO.map((_, n) => fraseSinTiempo(75, { libres: 60 }, n))
    assert.equal(new Set(v).size, FRASES_SIN_TIEMPO.length)
    assert.ok(v.every((x) => !/undefined|null|NaN/.test(x)))
    const w = FRASES_JUSTO.map((_, n) => fraseSinTiempo(30, { libres: 60 }, n))
    assert.deepEqual([new Set(w).size, w.some((x) => v.includes(x) || /undefined/.test(x))], [FRASES_JUSTO.length, false])
    assert.deepEqual([60, 75, 1, 120].map(duracion), ['1 hora', '1 hora y 15 minutos', '1 minuto', '2 horas'])
  },
  'recetas: envía lo preparado y los minutos libres solo si llegan': async () => {
    simular({ content: JSON.stringify({ recetas: [receta()] }) })
    await llamar({ accion: 'recetas', hay: [], antojo: 'lasaña', preparadas: [{ nombre: 'Sopa', fecha: '2026-12-27', receta_id: 4 }], minutos_libres: 90 })
    const d = JSON.parse(enviado.messages[1].content)
    assert.deepEqual([d.preparadas, d.minutos_libres, d.antojo], [[{ nombre: 'Sopa', fecha: '2026-12-27' }], 90, 'lasaña'])
  },
  'charla: responde sin cambiar la receta, o la devuelve completa': async () => {
    const { nombre, ...datos } = receta()
    const pedido = { accion: 'ajustar', receta: { nombre, datos, id: 9, favorita: true }, mensaje: '¿Y sin huevo?', hay: [{ nombre: 'Arroz' }], chat: Array.from({ length: 12 }, (_, i) => ({ de: i % 2 ? 'ia' : 'usuario', texto: 'm' + i })) }
    simular({ content: '{"respuesta":"Use tomate.","receta":null}' })
    let [estado, j] = await llamar(pedido)
    assert.deepEqual([estado, j.respuesta, j.receta], [200, 'Use tomate.', null])
    const d = JSON.parse(enviado.messages[1].content)
    assert.deepEqual(Object.keys(d), ['hoy', 'receta', 'hay', 'charla', 'mensaje'])
    assert.equal(d.receta.id, undefined)
    assert.deepEqual([d.charla.length, d.charla.at(-1).texto], [8, 'm11'])
    simular({ content: JSON.stringify({ respuesta: 'Listo.', receta: receta({ nombre: 'Arroz con tomate' }) }) });
    [estado, j] = await llamar(pedido)
    assert.equal(j.receta.nombre, 'Arroz con tomate')
    simular({ content: JSON.stringify({ respuesta: 'Listo.', receta: receta({ pasos: [] }) }) })
    assert.equal((await llamar(pedido))[0], 502)
    enviado = null
    await assert.rejects(ajustarReceta({ apiKey: 'k', receta: pedido.receta, mensaje: ' ' }), /mensaje/)
    assert.equal(enviado, null)
  },
  'solo entra el propietario': async () => {
    simular({}, { propietario: false })
    assert.equal((await llamar({ accion: 'recetas' }))[0], 403)
    assert.equal((await llamar({ accion: 'recetas' }, null))[0], 401)
    assert.equal(enviado, null)
    simular({})
    assert.equal((await llamar({ accion: 'otra' }))[0], 400)
    assert.equal((await llamar({ accion: 'recetas', hay: [] }))[0], 502)
    assert.equal(enviado, null)
  },
  'recetas: envía solo lo anunciado y limpia la respuesta': async () => {
    simular({ content: JSON.stringify({ recetas: [receta({ ingredientes: [{ nombre: 'Arroz', cantidad: 200, unidad: 'g' }, { nombre: 'Ajo', cantidad: 2, unidad: 'dientes' }, { cantidad: 1 }] }), receta({ pasos: [] }), 'basura'] }) })
    const [estado, j] = await llamar({ accion: 'recetas', modo: 'ahorro', porciones: '2', hay: [{ nombre: 'Arroz', cantidad: 500, unidad: 'g', vence: null, id: 7 }, { nombre: 'Leche', cantidad: 0, unidad: 'ml' }], saldo: 99 })
    assert.equal(estado, 200)
    assert.equal(j.recetas.length, 1)
    assert.deepEqual(j.recetas[0].ingredientes[1], { nombre: 'Ajo', cantidad: null, unidad: 'unidad', seccion: 'otros' })
    const datos = JSON.parse(enviado.messages[1].content)
    assert.deepEqual(Object.keys(datos), ['hoy', 'porciones', 'hay', 'evitar'])
    assert.deepEqual(datos.hay, [{ nombre: 'Arroz', cantidad: 500, unidad: 'g' }])
    assert.match(enviado.messages[0].content, /Modo Ahorro/)
    assert.equal(enviado.tools, undefined)
  },
  'recetas: respuesta cortada o error de DeepSeek': async () => {
    simular({ content: '{"recetas":[{"nombre":"A' })
    assert.equal((await llamar({ accion: 'recetas', hay: [{ nombre: 'Arroz' }] }))[0], 502)
    simular({}, { estado: 402 })
    assert.equal((await llamar({ accion: 'recetas', hay: [{ nombre: 'Arroz' }] }))[0], 502)
    simular(Object.assign(new Error('x'), { name: 'TimeoutError' }))
    assert.equal((await llamar({ accion: 'recetas', hay: [{ nombre: 'Arroz' }] }))[0], 504)
  },
  'precios: descarta lo que no salió de la búsqueda': async () => {
    const precios = [oferta(), oferta({ url: 'https://exito.com/inventado' }), oferta({ url: 'javascript:alert(1)' }), oferta({ precio: 0 }), oferta({ producto: 'Oro' })]
    simular({ content: 'Aquí está:\n```json\n' + JSON.stringify({ precios }) + '\n```', ...busqueda })
    const [estado, j] = await llamar({ accion: 'precios', productos: ['Arroz', 'Sal', 'Ajo', 'Papa', 'Yuca'], ciudad: 'Cali' })
    assert.equal(estado, 200)
    assert.deepEqual(j.precios, [oferta()])
    assert.equal(j.descartados, 4)
    assert.equal(j.productos.length, 4)
    assert.deepEqual(enviado.tools, [{ type: 'deepseek_web_search' }])
    assert.equal(enviado.response_format, undefined) // con búsqueda web, DeepSeek rechaza el modo JSON
  },
  'precios: sin búsqueda no hay precios': async () => {
    simular({ content: JSON.stringify({ precios: [oferta()] }) })
    assert.deepEqual((await llamar({ accion: 'precios', productos: ['Arroz'] }))[1].precios, [])
    simular({ content: 'No encontré nada' })
    assert.equal((await llamar({ accion: 'precios', productos: ['Arroz'] }))[0], 502)
  },
  'la clave ignora tildes, mayúsculas y espacios': () => assert.equal(clave('  Café   MOLIDO '), 'cafe molido'),
}
let fallas = 0
for (const [nombre, prueba] of Object.entries(casos)) {
  try { await prueba(); console.log('OK    ', nombre) } catch (e) { fallas++; console.log('FALLA ', nombre, '\n', e.message) }
}
process.exitCode = fallas ? 1 : 0
