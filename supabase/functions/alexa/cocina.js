// Cocinar y mercar por voz: qué preparar, qué falta, la lista de compras y los pasos de la receta elegida.
// Las recetas las propone DeepSeek (server/recetas.js); lo que hay y lo que falta se calcula con las reglas de la app.
// Sin red ni base de datos, para poder probarlo en Node (scripts/probar-alexa.mjs).
//
// deps = {
//   despensa(), compras(), recetas(): lo guardado en la app (recetas, de la más nueva a la más vieja)
//   buscarRecetas(pedido): pide recetas a DeepSeek en segundo plano y las guarda al llegar
//   elegirReceta(id), marcarPaso(id, n), marcarFavorita(id), agregarCompras(items)
// }
import { agotado, clave, compararReceta, faltanFavoritas, paraComprar } from '../../../src/lib/mercado.js'
import { enumerar, normalizar, numero, palabras } from './preguntas.js'

export const PASOS_COCINA = ['antojo', 'permiso_cocina', 'cocinando', 'elegir_receta', 'preparar', 'favorita', 'compras_favoritas']
const CUANTAS = 2 // menos recetas que en la app: por voz se comparan mal y tardan más
const VIGENCIA_MS = 60_000 // pasado este tiempo, lo que se pidió ya no llegó
const MAX_LEIDOS = 12

const TEXTOS = {
  formal: {
    antojo: '¿Qué se le antoja? Diga un plato, o diga: con lo que tengo. Para buscar ideas envío a DeepSeek su respuesta y los productos de su despensa.',
    antojoCorto: '¿Qué plato se le antoja, o busco algo con lo que tiene?',
    permiso: (que) => `Para buscar ${que}, envío a DeepSeek ese pedido y los productos de su despensa. ¿Lo autoriza?`,
    vacia: 'Su despensa está vacía en la aplicación, así que no sé qué tiene en casa. Agregue sus productos en Mercado, o dígame un plato y le digo qué comprar. ¿Qué plato se le antoja?',
    esperando: 'DeepSeek todavía está armando las recetas. ¿Miro si ya están?',
    fallo: 'DeepSeek no pudo enviar las recetas. Inténtelo de nuevo en unos minutos.',
    cual: '¿Cuál prefiere? También puede decir: otras.',
    guardada: (nombre) => `Ya tiene guardada la receta ${nombre}. ¿Hacemos esa o busco otras?`,
    elegida: (nombre, porciones) => `Listo, quedó elegida ${nombre}${porciones}.`,
    tieneTodo: 'Tiene todos los ingredientes. ¿Le digo cómo prepararla?',
    falta: (cosas) => `Le falta ${cosas}. Ya lo agregué a la lista de compras.`,
    yaEnLista: (cosas) => `Le falta ${cosas}. Ya estaba en la lista de compras.`,
    revise: (cosas) => ` Revise si le alcanza ${cosas}.`,
    despues: ' Cuando vaya a cocinar, pregúnteme cómo prepararla.',
    sinElegida: 'Todavía no ha elegido una receta. Pregúnteme: ¿qué puedo cocinar hoy?',
    sigo: 'Diga siguiente para continuar, o repite.',
    fin: '¡Buen provecho!',
    pausa: 'De acuerdo. Cuando vuelva, diga: siguiente paso.',
    guardar: '¿La guardo en sus favoritas?',
    favorita: (nombre) => `Guardé ${nombre} en sus recetas favoritas.`,
    sinFavoritas: 'Todavía no tiene recetas favoritas. Cuando elija una, diga: guárdala en favoritas.',
    favoritas: (nombres) => `Sus recetas favoritas son ${nombres}. ¿Cuál prepara?`,
    listaVacia: 'Su lista de compras está vacía.',
    lista: (cosas) => `En la lista de compras tiene ${cosas}.`,
    faltaFavoritas: (cosas) => `Para sus favoritas falta: ${cosas}. ¿Lo agrego a la lista?`,
    agregado: (que) => `Agregué ${que} a la lista de compras.`,
    queAgrego: '¿Qué agrego a la lista? Diga, por ejemplo: agrega leche a la lista.',
    hay: (cosas) => `En casa tiene ${cosas}.`,
    sinProductos: 'No tiene productos registrados ahí. Se agregan en la aplicación, en Mercado.',
  },
  cercano: {
    antojo: '¿Qué se te antoja? Dime un plato, o dime: con lo que tengo. Para buscar ideas le mando a DeepSeek tu respuesta y los productos de tu despensa.',
    antojoCorto: '¿Qué plato se te antoja, o busco algo con lo que tienes?',
    permiso: (que) => `Para buscar ${que}, le mando a DeepSeek ese pedido y los productos de tu despensa. ¿Me autorizas?`,
    vacia: 'Uy, tu despensa está vacía en la app, así que no sé qué tienes en la casa. Agrega tus productos en Mercado, o dime un plato y te digo qué comprar. ¿Qué plato se te antoja?',
    esperando: 'Dame un momentico, que DeepSeek todavía está armando las recetas. ¿Miro si ya están?',
    fallo: 'Uy, DeepSeek no pudo mandar las recetas. Probemos otra vez en unos minutos.',
    cual: '¿Cuál hacemos? Si no te gustan, dime: otras.',
    guardada: (nombre) => `Ya tienes guardada la receta ${nombre}. ¿Hacemos esa o busco otras?`,
    elegida: (nombre, porciones) => `Listo, quedó elegida ${nombre}${porciones}.`,
    tieneTodo: 'Tienes todos los ingredientes. ¿Te digo cómo prepararla?',
    falta: (cosas) => `Te falta ${cosas}. Ya lo agregué a la lista de compras.`,
    yaEnLista: (cosas) => `Te falta ${cosas}. Ya estaba en la lista de compras.`,
    revise: (cosas) => ` Revisa si te alcanza ${cosas}.`,
    despues: ' Cuando vayas a cocinar, pregúntame cómo prepararla.',
    sinElegida: 'Todavía no has elegido una receta. Pregúntame: ¿qué puedo cocinar hoy?',
    sigo: 'Dime siguiente para continuar, o repite.',
    fin: '¡Buen provecho!',
    pausa: 'Dale. Cuando vuelvas, dime: siguiente paso.',
    guardar: '¿La guardo en tus favoritas?',
    favorita: (nombre) => `Listo, guardé ${nombre} en tus recetas favoritas.`,
    sinFavoritas: 'Todavía no tienes recetas favoritas. Cuando elijas una, dime: guárdala en favoritas.',
    favoritas: (nombres) => `Tus recetas favoritas son ${nombres}. ¿Cuál preparamos?`,
    listaVacia: 'Tu lista de compras está vacía.',
    lista: (cosas) => `En la lista de compras tienes ${cosas}.`,
    faltaFavoritas: (cosas) => `Para tus favoritas falta: ${cosas}. ¿Lo agrego a la lista?`,
    agregado: (que) => `Listo, agregué ${que} a la lista de compras.`,
    queAgrego: '¿Qué agrego a la lista? Dime, por ejemplo: agrega leche a la lista.',
    hay: (cosas) => `En la casa tienes ${cosas}.`,
    sinProductos: 'No tienes productos registrados ahí. Se agregan en la app, en Mercado.',
  },
}

// ---- Qué está pidiendo ----
// Recibe el texto ya normalizado. null si no habla de cocinar ni de mercar.
export function interpretarCocina(t) {
  const es = (r) => r.test(t)
  if (es(/\b(gast\w*|cuanto|cuanta|presupuesto|tope|pag(o|ue|ar|ado)|cuesta|deb\w+|ahorr(o|e|ar|ado))\b/) && !es(/\brecetas?\b/)) return null
  const c = (accion, mas) => ({ tema: 'cocina', accion, ...mas })
  const agregar = t.match(/^(?:por favor )?(?:me )?(?:agreg|anad|apunt|anot|pon|mete|suma)\w* (.+?) (?:a|en) (?:la |mi )?lista(?: (?:de(?:l)? )?(?:compras?|mercado))?$/)
    ?? t.match(/^(?:agreg|anad|apunt|anot|pon|mete|suma)\w* (?:a|en) (?:la |mi )?lista(?: (?:de(?:l)? )?(?:compras?|mercado))? (.+)$/)
  if (agregar) return c('agregar', { que: agregar[1] })
  if (es(/^(guard|marc)\w* .*\breceta\b/)) return c('favorita')
  if (es(/\b(favorit[oa]s?)\b/)) return c(es(/\b(guard|agreg|anad|pon|marc|mete)\w*/) ? 'favorita' : 'favoritas')
  if (es(/\b(voy|estoy) (al |a |de |en |para |pa |por )?(hacer )?(el |la |las |los )?(compras?|comprar|mercar|mercado|supermercado|super|tienda|plaza|d1|ara|exito)\b/) || es(/\blista( de| del)? (las |los )?(compras?|mercado)\b/) || es(/\bque (me |nos )?(falta|toca|hay que|tengo que|debo|necesito) (por )?(comprar|mercar)\b/) || es(/\bque (me |nos )?falta (de mercado|en (la )?(casa|cocina|despensa|nevera|alacena))\b/)) return c('compras')
  if (es(/\bfalta\w* (para|de|en) (la |esa |esta )?receta\b/)) return c('falta')
  if (es(/\breceta (que )?(seleccionad|elegid|escogid|elegi|escogi)\w*/)) return c('ingredientes')
  if (es(/\b(siguiente|proximo|anterior|ultimo) paso\b|\bpaso (numero )?\w+$|^(repi\w* )?el paso$|\b(instrucciones|indicaciones|preparacion|pasos)\b/) || es(/\bcomo (se |lo |la |le )?(prepar|cocin|hag|hac)\w*/)) return c('preparar')
  if (es(/\b(que|cuales) (ingredientes|lleva|necesito para)\b|\bingredientes\b/)) return c('ingredientes')
  if (es(/\b(despensa|nevera|alacena)\b/) && !es(/\b(cocin|prepar|recet|com(er|o|emos))\w*/)) return c('despensa')
  if (es(/\brecetas?\b/) || es(/\b(que|algo|quiero|quisiera|antoja|puedo|podria|vamos a|voy a)\b.*\b(cocin\w*|prepar(o|ar|amos|emos)|comer|como hoy|almorzar|cenar|desayunar|almuerzo|cena|desayuno)\b/) || es(/\bideas? (de|para) (la |el )?(comida|almuerzo|cena|desayuno)\b/) || (es(/\bquiero hacer (un|una|unas|unos)\b/) && !es(/\b(analisis|ingreso|plan|meta|registro|movimiento|compra|cierre|resumen)\b/)) || es(/\b(cocinar|cocino|tengo hambre|se me antoja|antojo)\b/)) return c('cocinar', { antojo: antojoDe(t) })
  return null
}

const RELLENO = /\b(que|cual|ayud\w*|cambi\w*|ideas?|comida|otras?|me|te|se|le|lo|hoy|manana|ahora|puedo|podria|podemos|quiero|quisiera|quieres|vamos|voy|a|para|cocin\w*|prepar\w*|comer|hacer|haz|hago|dame|busca\w*|dime|sugiere\w*|recomienda\w*|una?|unas|unos|algo|alguna|recetas?|de|antoja|antojo|tengo hambre|ganas|el|la|las|los|almorzar|almuerzo|cenar|cena|desayunar|desayuno|por favor|y|es|esta noche|echo|noche|tarde|tengo|hay|hambre|con|en|casa|la casa)\b/g
export const conLoQueHay = (t) => /\b(con )?(lo|las cosas|los productos|los ingredientes) que (tengo|hay|tenemos|haya|tenga)\b|\b(lo que sea|cualquier cosa|no se|nada en especial|sorprendeme|me da igual|da lo mismo)\b/.test(t)
// Lo que queda de la frase al quitar "qué puedo cocinar hoy…": "arroz con pollo", "algo rápido". '' si no dijo nada concreto.
export function antojoDe(texto) {
  const t = normalizar(texto)
  if (!t.replace(RELLENO, ' ').trim()) return conLoQueHay(t) ? 'con lo que tengo' : ''
  return t.replace(/^.*?\b(?:cocinar|cocino|preparar|preparo|comer|hacer|receta(?:s)?|antoja|antojo|ganas)\b ?/, '').replace(/^(?:de|con(?! lo que)|para|hoy|una?|unas|unos)\b ?/, '').replace(/(?: (?:para )?(?:hoy|esta noche|el almuerzo|la cena|el desayuno)| por favor)+$/, '').trim() || t
}

// ---- Cómo suena ----
export function cantidadVoz(i) {
  const n = Number(i.cantidad)
  const nombre = i.nombre[0].toLowerCase() + i.nombre.slice(1)
  if (i.cantidad == null || !(n > 0)) return nombre
  const voz = (x) => String(Math.round(x * 10) / 10).replace('.', ' coma ')
  if (i.unidad === 'unidad') return n === 1 ? `una unidad de ${nombre}` : `${voz(n)} unidades de ${nombre}`
  if (i.unidad === 'g' && n === 500) return `una libra de ${nombre}`
  const [chica, grande] = i.unidad === 'g' ? ['gramos', 'kilo'] : ['mililitros', 'litro']
  if (n < 1000) return `${voz(n)} ${chica} de ${nombre}`
  return n === 1000 ? `un ${grande} de ${nombre}` : `${voz(n / 1000)} ${grande}s de ${nombre}`
}
const leer = (cosas) => (cosas.length > MAX_LEIDOS ? `${cosas.slice(0, MAX_LEIDOS).join(', ')} y ${cosas.length - MAX_LEIDOS} cosas más, que están en la aplicación` : enumerar(cosas))
const porcionesVoz = (r) => (r.datos.porciones ? `, para ${r.datos.porciones === 1 ? 'una porción' : `${r.datos.porciones} porciones`}` : '')


// La receta que se nombró. Con todas las palabras que se dijeron, para no confundir "arroz con leche" con "arroz con pollo".
function nombrada(texto, recetas) {
  const dichas = palabras(texto).filter((p) => p.length > 2 && !['receta', 'favorita', 'preparo', 'preparar', 'prepara', 'como', 'hago', 'hacer', 'paso', 'los', 'las', 'con', 'del', 'una', 'para', 'quiero', 'ingrediente', 'lleva', 'esa', 'hacemo', 'dame', 'dime', 'que', 'puedo', 'cocinar', 'cocino'].includes(p))
  return dichas.length ? recetas.find((r) => { const p = palabras(r.nombre); return dichas.every((d) => p.includes(d)) }) : undefined
}

// ---- Conversación ----
// `x` trae lo que hace falta de logica.js: { deps, inicio, limite, pausa, tono, respuesta, contestar }.
// `que` es { texto } si habló libremente, o { si: true } o { no: true }. Devuelve null si no le corresponde.
export async function atenderCocina(que, q, atributos, x) {
  const { deps, respuesta, contestar } = x
  const v = TEXTOS[x.tono] ?? TEXTOS.formal
  const t = normalizar(que.texto)
  const preguntar = (texto, paso, mas = {}, repetir = texto) => respuesta(texto, { seguir: true, repetir, atributos: { paso, ...mas } })
  const enPaso = PASOS_COCINA.includes(atributos.paso) ? atributos.paso : null

  // Un plato es texto libre: sin pedir ese dato expresamente, Alexa no lo entrega.
  const esperarAntojo = (texto) => {
    const r = preguntar(texto, 'antojo', {}, v.antojoCorto)
    r.response.directives = [{ type: 'Dialog.ElicitSlot', slotToElicit: 'antojo', updatedIntent: { name: 'AntojoIntent', confirmationStatus: 'NONE', slots: { antojo: { name: 'antojo', confirmationStatus: 'NONE' } } } }]
    return r
  }

  const buscar = async (antojo) => {
    const [despensa, recetas] = await Promise.all([deps.despensa(), deps.recetas()])
    const hay = despensa.filter((p) => !agotado(p) && (!p.vence || p.vence >= deps.hoy())).map(({ nombre, cantidad, unidad, vence }) => ({ nombre, cantidad, unidad, vence }))
    const soloCasa = conLoQueHay(normalizar(antojo))
    if (!hay.length && soloCasa) return esperarAntojo(v.vacia)
    const ultimo = recetas[0]?.id ?? 0
    await deps.buscarRecetas({
      cuantas: CUANTAS, porciones: recetas.find((r) => r.datos.porciones)?.datos.porciones ?? 2,
      modo: soloCasa || /\b(econom\w*|barat\w*|ahorr\w*)\b/.test(normalizar(antojo)) ? 'ahorro' : 'libre',
      hay, antojo: soloCasa ? '' : antojo, evitar: recetas.slice(0, 10).map((r) => r.nombre),
    })
    return esperar({ ultimo, antojo, desde: deps.ahora() })
  }

  const esperar = async (a) => {
    for (;;) {
      const nuevas = (await deps.recetas()).filter((r) => r.id > a.ultimo).slice(0, CUANTAS).reverse()
      if (nuevas.length) return proponer(nuevas, a.antojo)
      if (deps.ahora() - a.desde > VIGENCIA_MS) return respuesta(v.fallo)
      if (deps.ahora() - x.inicio + x.pausa >= x.limite) return preguntar(v.esperando, 'cocinando', a)
      await deps.esperar(x.pausa)
    }
  }

  const proponer = async (recetas, antojo) => {
    const despensa = await deps.despensa()
    const partes = recetas.map((r, i) => {
      const n = paraComprar(r, despensa).length
      return `${recetas.length > 1 ? `${['La primera', 'La segunda', 'La tercera'][i]}: ` : ''}${r.nombre}${r.datos.minutos ? `, ${r.datos.minutos} minutos` : ''}, ${n === 0 ? 'con todo en casa' : n === 1 ? 'falta un ingrediente' : `faltan ${n} ingredientes`}`
    })
    return preguntar(`${partes.join('. ')}. ${v.cual}`, 'elegir_receta', { ids: recetas.map((r) => r.id), antojo }, v.cual)
  }

  const elegir = async (r) => {
    const [despensa, lista] = await Promise.all([deps.despensa(), deps.compras()])
    await deps.elegirReceta(r.id)
    const inicio = v.elegida(r.nombre, porcionesVoz(r))
    const faltan = paraComprar(r, despensa)
    const dudas = compararReceta(r.datos.ingredientes, despensa).filter((i) => i.estado === 'revisar').map((i) => i.nombre.toLowerCase())
    const revise = dudas.length ? v.revise(leer(dudas)) : ''
    if (!faltan.length) return preguntar(`${inicio}${revise} ${v.tieneTodo}`, 'preparar', { id: r.id }, v.tieneTodo)
    // Elegirla otra vez no debe sumar los mismos ingredientes a la lista.
    const puestos = lista.filter((i) => !i.comprado && i.para?.includes(r.nombre)).map((i) => clave(i.nombre))
    const nuevos = faltan.filter((i) => !puestos.includes(clave(i.nombre)))
    if (nuevos.length) await deps.agregarCompras(nuevos)
    return contestar(`${inicio} ${(nuevos.length ? v.falta : v.yaEnLista)(leer(faltan.map(cantidadVoz)))}${revise}${v.despues}`)
  }

  const preparar = async (r, n) => {
    const pasos = r.datos.pasos
    const paso = Math.min(Math.max(n, 1), pasos.length)
    await deps.marcarPaso(r.id, paso)
    const inicio = paso === 1 ? `${r.nombre}${porcionesVoz(r)}, ${pasos.length === 1 ? 'un paso' : `${pasos.length} pasos`}. ` : ''
    const texto = `${inicio}Paso ${paso}: ${pasos[paso - 1].replace(/[.\s]*$/, '')}.`
    if (paso < pasos.length) return preguntar(`${texto} ${v.sigo}`, 'preparar', { id: r.id, n: paso }, v.sigo)
    const cierre = `${texto} Ese es el último paso.${r.datos.consejo ? ` ${r.datos.consejo.replace(/[.\s]*$/, '')}.` : ''} ${v.fin}`
    return r.favorita ? contestar(cierre) : preguntar(`${cierre} ${v.guardar}`, 'favorita', { id: r.id }, v.guardar)
  }

  const guardarFavorita = async (r) => { await deps.marcarFavorita(r.id); return contestar(v.favorita(r.nombre)) }
  const pedirAntojo = () => esperarAntojo(v.antojo)
  // Si ya hay una receta con ese nombre, se ofrece antes de gastar en otras.
  const conAntojo = async (antojo, autorizado) => {
    const guardada = !conLoQueHay(normalizar(antojo)) && nombrada(antojo, await deps.recetas())
    if (guardada) return preguntar(v.guardada(guardada.nombre), 'elegir_receta', { ids: [guardada.id], antojo })
    return autorizado ? buscar(antojo) : preguntar(v.permiso(conLoQueHay(normalizar(antojo)) ? 'recetas con lo que hay en casa' : `recetas de ${antojo}`), 'permiso_cocina', { antojo })
  }

  // ---- Respuestas a lo que se acaba de preguntar ----
  const nueva = q?.tema === 'cocina' ? q : null
  if (enPaso === 'antojo') {
    if (que.no) return null
    if (que.si || !t) return pedirAntojo()
    // Aquí casi cualquier frase es el antojo, aunque suene a otra pregunta ("con lo que tengo").
    if (q?.tema !== 'cerrar' && (!nueva || nueva.accion === 'cocinar')) return conAntojo(nueva ? nueva.antojo || 'con lo que tengo' : antojoDe(t) || 'con lo que tengo', true)
  }
  if (enPaso === 'permiso_cocina') {
    if (que.si || /^(si|claro|dale|listo|autorizo|hagale|bueno|de una)\b/.test(t)) return buscar(atributos.antojo)
    if (que.no) return null
    if (!q?.tema) return conAntojo(atributos.antojo, false)
  }
  if (enPaso === 'cocinando' && (que.si || (!que.no && !q?.tema))) return esperar({ ultimo: atributos.ultimo, antojo: atributos.antojo, desde: atributos.desde })
  if (enPaso === 'elegir_receta' && !que.no) {
    const recetas = (await deps.recetas()).filter((r) => atributos.ids.includes(r.id)).sort((a, b) => atributos.ids.indexOf(a.id) - atributos.ids.indexOf(b.id))
    if (/\b(otras?|ninguna|nuevas?|diferentes?|distintas?|mas opciones)\b/.test(t)) return atributos.antojo ? buscar(atributos.antojo) : pedirAntojo()
    const i = [/\b(primer[ao]?|uno|una|1)\b/, /\b(segund[ao]|dos|2)\b/, /\b(tercer[ao]?|tres|3)\b/].findIndex((r) => r.test(t))
    const r = nombrada(t, recetas) ?? recetas[i] ?? (/\b(ultima)\b/.test(t) ? recetas.at(-1) : recetas.length === 1 && (que.si || /\b(esa|si|dale)\b/.test(t)) ? recetas[0] : null)
    if (r) return elegir(r)
    if (que.si || !q?.tema) return preguntar(v.cual, 'elegir_receta', { ids: atributos.ids, antojo: atributos.antojo })
  }
  if (enPaso === 'preparar') {
    const r = (await deps.recetas()).find((z) => z.id === atributos.id)
    const n = atributos.n ?? 0
    if (que.no) return n ? respuesta(v.pausa) : null
    if (r && (que.si || !t || /\b(siguiente|sigue|sigamos|continua\w*|listo|dale|proximo|adelante|otro)\b/.test(t))) return preparar(r, n + 1)
    if (r && /\b(repi\w*|otra vez|de nuevo|como)\b/.test(t)) return preparar(r, n || 1)
    if (r && !q?.tema && !numero(t)) return preguntar(v.sigo, 'preparar', { id: r.id, n })
  }
  if (enPaso === 'favorita' && (que.si || /\b(si|dale|claro)\b/.test(t))) {
    const r = (await deps.recetas()).find((z) => z.id === atributos.id)
    if (r) return guardarFavorita(r)
  }
  if (enPaso === 'compras_favoritas' && (que.si || /\b(si|dale|claro|agreg\w*)\b/.test(t))) {
    const [recetas, despensa, lista] = await Promise.all([deps.recetas(), deps.despensa(), deps.compras()])
    const items = faltanFavoritas(recetas, despensa, lista).flatMap((f) => f.faltan)
    if (items.length) await deps.agregarCompras(items)
    return contestar(v.agregado(leer(items.map(cantidadVoz))))
  }
  if (!nueva) return null

  // ---- Pedidos nuevos ----
  switch (nueva.accion) {
    case 'cocinar':
      return nueva.antojo ? conAntojo(nueva.antojo, false) : pedirAntojo()
    case 'agregar': {
      const cosas = nueva.que.split(/ y | e /).map((c) => c.replace(/^(la|el|los|las|un|una|unos|unas|mas)\b ?/, '').trim()).filter(Boolean)
      if (!cosas.length) return contestar(v.queAgrego)
      await deps.agregarCompras(cosas.map((c) => ({ nombre: c[0].toUpperCase() + c.slice(1, 80), cantidad: null, unidad: 'unidad' })))
      return contestar(v.agregado(enumerar(cosas)))
    }
    case 'compras': {
      const [lista, recetas, despensa] = await Promise.all([deps.compras(), deps.recetas(), deps.despensa()])
      const faltan = lista.filter((i) => !i.comprado)
      const inicio = faltan.length ? v.lista(leer(faltan.map(cantidadVoz))) : v.listaVacia
      const favoritas = faltanFavoritas(recetas, despensa, lista)
      if (!favoritas.length) return contestar(inicio)
      const detalle = favoritas.slice(0, 3).map(({ receta, faltan: f }) => `en ${receta.nombre}, ${leer(f.map(cantidadVoz))}`).join('. ')
      return preguntar(`${inicio} ${v.faltaFavoritas(detalle)}`, 'compras_favoritas')
    }
    case 'favoritas': {
      const favoritas = (await deps.recetas()).filter((r) => r.favorita)
      return favoritas.length ? preguntar(v.favoritas(enumerar(favoritas.slice(0, 6).map((r) => r.nombre))), 'elegir_receta', { ids: favoritas.map((r) => r.id) }) : contestar(v.sinFavoritas)
    }
    case 'despensa': {
      const seccion = t.match(/\b(nevera|alacena)\b/)?.[1]
      const cosas = (await deps.despensa()).filter((p) => !agotado(p) && (!seccion || p.seccion === seccion))
      return contestar(cosas.length ? v.hay(leer(cosas.map(cantidadVoz))) : v.sinProductos)
    }
  }
  // Lo que sigue es sobre una receta: la que nombró, la de esta conversación o la elegida.
  const recetas = await deps.recetas()
  const r = nombrada(t.replace(/\b(guard|agreg|anad|pon|marc|mete)\w*|\b(mis|mi|favorit\w*|siguiente|proximo|anterior|ultimo|numero|instrucciones|indicaciones|preparacion|pasos?|repit\w*)\b/g, ' '), recetas)
    ?? recetas.find((z) => z.id === atributos.id) ?? (atributos.ids?.length === 1 ? recetas.find((z) => z.id === atributos.ids[0]) : null) ?? recetas.find((z) => z.elegida)
  if (!r) return contestar(v.sinElegida)
  if (nueva.accion === 'favorita') return guardarFavorita(r)
  if (nueva.accion === 'falta') {
    const faltan = paraComprar(r, await deps.despensa())
    return contestar(faltan.length ? `Para ${r.nombre} falta ${leer(faltan.map(cantidadVoz))}.` : `Para ${r.nombre} no falta nada.`)
  }
  if (nueva.accion === 'ingredientes') return contestar(`${r.nombre}${porcionesVoz(r)}: ${leer(r.datos.ingredientes.map(cantidadVoz))}.`)
  const actual = r.paso ?? 0
  const dicho = t.match(/\bpaso (?:numero )?(\w+)$/)
  const n = dicho && numero(dicho[1]) != null ? numero(dicho[1]) : dicho?.[1] === 'uno' ? 1 : null
  return preparar(r, n ?? (/\b(siguiente|proximo) paso\b/.test(t) ? actual + 1 : /\banterior\b/.test(t) ? actual - 1 : /^repi\w* el paso$/.test(t) ? actual : /\bultimo paso\b/.test(t) ? r.datos.pasos.length : 1))
}
