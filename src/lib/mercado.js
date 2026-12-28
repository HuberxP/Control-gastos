// Reglas de la despensa, las recetas y el mercado. La IA propone recetas y busca precios;
// lo que falta, lo que alcanza y los totales se calculan aquí. Sin dependencias: se prueba con Node.

// Todo se guarda en g, ml o unidad. Cada medida dice a cuál base pertenece y por cuánto se multiplica.
export const MEDIDAS = {
  unidad: ['unidad', 1, 'Unidades'], g: ['g', 1, 'Gramos'], lb: ['g', 500, 'Libras'], kg: ['g', 1000, 'Kilos'], ml: ['ml', 1, 'Mililitros'], l: ['ml', 1000, 'Litros'],
}
export const SECCIONES = { nevera: 'Nevera', alacena: 'Alacena', otros: 'Otros' }
export const DIAS_PRECIO = 7 // un precio consultado hace menos de una semana se reutiliza sin volver a preguntar

const TILDES = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u' }
// Igual que clave_producto() en la base de datos.
export const clave = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase().replace(/[áéíóúü]/g, (c) => TILDES[c])

// Vacío = sin medir (null); cero = agotado. Devuelve null si lo escrito no es una cantidad.
export const aBase = (texto, medida) => {
  const [unidad, factor] = MEDIDAS[medida]
  const t = String(texto ?? '').trim().replace(',', '.')
  if (t === '') return { cantidad: null, unidad }
  return /^\d+(\.\d+)?$/.test(t) ? { cantidad: Math.round(Number(t) * factor * 100) / 100, unidad } : null
}
export const agotado = (p) => p.cantidad != null && Number(p.cantidad) === 0

const n2 = (n) => Number(n).toLocaleString('es-CO', { maximumFractionDigits: 2 })
export const verCantidad = ({ cantidad, unidad }) => {
  if (cantidad == null) return ''
  const n = Number(cantidad)
  if (unidad === 'unidad') return n2(n) + (n === 1 ? ' unidad' : ' unidades')
  return n >= 1000 ? `${n2(n / 1000)} ${unidad === 'g' ? 'kg' : 'l'}` : `${n2(n)} ${unidad}`
}

// Compara la receta con la despensa de hoy: 'hay', 'revisar' (hay, pero no se sabe si alcanza) o 'falta' (con cuánto falta).
export function compararReceta(ingredientes, despensa) {
  const casa = Object.fromEntries(despensa.map((p) => [clave(p.nombre), p]))
  return ingredientes.map((i) => {
    const p = casa[clave(i.nombre)]
    if (p?.seccion) i = { ...i, seccion: p.seccion } // manda la sección de la despensa, no la que propuso la IA
    if (!p || agotado(p)) return { ...i, estado: 'falta', falta: i.cantidad ?? null }
    if (i.cantidad == null) return { ...i, estado: 'hay' }
    if (p.cantidad == null || p.unidad !== i.unidad) return { ...i, estado: 'revisar' }
    const falta = Number(i.cantidad) - Number(p.cantidad)
    return falta > 0 ? { ...i, estado: 'falta', falta } : { ...i, estado: 'hay' }
  })
}

// Lo que falta de una receta, listo para agregar_mercado().
export const paraComprar = (receta, despensa) => compararReceta(receta.datos.ingredientes, despensa).filter((i) => i.estado === 'falta')
  .map((i) => ({ nombre: i.nombre, cantidad: i.falta, unidad: i.unidad, seccion: i.seccion, para: receta.nombre }))

// De lo que falta, lo que todavía no se agregó a la lista para esta receta: elegirla otra vez no debe sumar lo mismo.
export function porAgregar(receta, despensa, lista) {
  const puestos = new Set(lista.filter((i) => !i.comprado && i.para?.includes(receta.nombre)).map((i) => clave(i.nombre)))
  return paraComprar(receta, despensa).filter((i) => !puestos.has(clave(i.nombre)))
}

// Favoritas a las que les falta algo que todavía no está en la lista de compras: [{ receta, faltan }].
export function faltanFavoritas(recetas, despensa, lista) {
  const pedido = new Set(lista.filter((i) => !i.comprado).map((i) => clave(i.nombre)))
  return recetas.filter((r) => r.favorita).map((receta) => ({ receta, faltan: paraComprar(receta, despensa).filter((i) => !pedido.has(clave(i.nombre))) })).filter((x) => x.faltan.length)
}

// Última consulta de cada producto en una ciudad, y la anterior para comparar. `consultas` viene de la más nueva a la más vieja.
export function ultimasConsultas(consultas, ciudad, ahora = Date.now()) {
  const r = {}
  for (const c of consultas) {
    if (c.ciudad !== clave(ciudad)) continue
    if (!r[c.clave]) r[c.clave] = { ...c, vigente: ahora - new Date(c.consultado) < DIAS_PRECIO * 864e5 }
    else r[c.clave].anterior ??= c
  }
  return r
}

// Cuánto cuesta llevar lo que pide la lista: si se conoce el contenido, los paquetes necesarios; si no, uno.
export function opciones(item, consulta) {
  return (consulta?.resultados || []).map((o) => {
    const mide = item.cantidad != null && o.contenido > 0 && o.unidad === item.unidad
    const paquetes = mide ? Math.ceil(Number(item.cantidad) / o.contenido) : 1
    const antes = consulta.anterior?.resultados.find((a) => a.url === o.url)?.precio
    return { ...o, mide, paquetes, costo: paquetes * o.precio, cambio: antes ? o.precio - antes : 0 }
  }).sort((a, b) => b.mide - a.mide || a.costo - b.costo)
}
export function totalMercado(items, consultas) {
  const mejores = items.map((i) => opciones(i, consultas[clave(i.nombre)])[0])
  return { total: mejores.reduce((s, o) => s + (o?.costo || 0), 0), con: mejores.filter(Boolean).length, sin: mejores.filter((o) => !o).length }
}
