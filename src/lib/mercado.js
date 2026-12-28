// Reglas de la despensa, las recetas y el mercado. La IA propone recetas y busca precios;
// lo que falta, lo que alcanza y los totales se calculan aquí. Sin dependencias: se prueba con Node.

// Todo se guarda en g, ml o unidad. Cada medida dice a cuál base pertenece y por cuánto se multiplica.
export const MEDIDAS = {
  unidad: ['unidad', 1, 'Unidades'], g: ['g', 1, 'Gramos'], lb: ['g', 500, 'Libras'], kg: ['g', 1000, 'Kilos'], ml: ['ml', 1, 'Mililitros'], l: ['ml', 1000, 'Litros'],
}
const ALIAS = [
  ['unidad', /^(unidad(es)?|und?s?|u)$/], ['g', /^(g|grs?|gramos?)$/], ['lb', /^(lbs?|libras?)$/],
  ['kg', /^(kgs?|kilos?|kilogramos?)$/], ['ml', /^(ml|mililitros?)$/], ['l', /^(l|lts?|litros?)$/],
]
export const DIAS_PRECIO = 7 // un precio consultado hace menos de una semana se reutiliza sin volver a preguntar

const TILDES = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u' }
// Igual que clave_producto() en la base de datos.
export const clave = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase().replace(/[áéíóúü]/g, (c) => TILDES[c])

const numero = (t) => (/^\d{1,3}(\.\d{3})+$/.test(t) ? Number(t.replace(/\./g, '')) : Number(t))
export const aBase = (cantidad, medida) => {
  const [unidad, factor] = MEDIDAS[medida] || MEDIDAS.unidad
  const n = Number(cantidad)
  return { cantidad: n > 0 ? Math.round(n * factor * 100) / 100 : null, unidad }
}

// "2 libras de papa, 12 huevos, arroz" → productos con cantidad en unidad base.
export function leerProductos(texto) {
  return String(texto).replace(/(\d),(\d)/g, '$1.$2').split(/[,;\n]+/).map((t) => t.trim().replace(/^[-•*]\s*/, '')).filter(Boolean).map((t) => {
    const m = t.match(/^(\d+(?:\.\d+)*)\s*(.*)$/)
    if (!m) return { nombre: capital(t), cantidad: null, unidad: 'unidad' }
    const [, palabra, resto] = m[2].match(/^(\S*)\s*(.*)$/)
    const medida = ALIAS.find(([, re]) => re.test(palabra.toLowerCase().replace(/\.$/, '')))?.[0]
    const nombre = (medida ? resto : m[2]).replace(/^de\s+/i, '').trim()
    return nombre ? { nombre: capital(nombre), ...aBase(numero(m[1]), medida || 'unidad') } : null
  }).filter((p) => p && p.nombre.length <= 80)
}
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1)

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
    if (!p) return { ...i, estado: 'falta', falta: i.cantidad ?? null }
    if (i.cantidad == null) return { ...i, estado: 'hay' }
    if (p.cantidad == null || p.unidad !== i.unidad) return { ...i, estado: 'revisar' }
    const falta = Number(i.cantidad) - Number(p.cantidad)
    return falta > 0 ? { ...i, estado: 'falta', falta } : { ...i, estado: 'hay' }
  })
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
