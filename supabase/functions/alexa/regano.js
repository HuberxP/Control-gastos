// Cómo cierra el análisis de DeepSeek en tono cercano. Lo comparten Alexa (index.ts) y el Asesor IA (server/asesor.js).
// Huber lo pidió así: contenido profesional, tono coloquial y un regaño final con insultos moderados,
// lanzado sin anunciarlo y distinto cada vez. En tono formal no hay regaño.

// Se sortean aquí porque la IA, si puede escoger, repite casi siempre los mismos. Sirven para cualquier género.
export const INSULTOS = ['sinvergüenza', 'botaratas', 'caradura', 'irresponsable', 'tarambana', 'bolsillo roto', 'badulaque', 'manos de colador']
export const EXCLAMACIONES = ['qué pendejada', 'qué descaro', 'qué conchudez', 'qué embarrada', 'qué sinvergüencería']
export const ESTILOS = ['empieza con una pregunta sarcástica', 'empieza con el insulto, sin saludar', 'empieza con una comparación exagerada', 'empieza con la cifra que más duele', 'empieza como quien se queda sin paciencia']

export function analisisColoquial(azar = Math.random) {
  const uno = (xs) => xs[Math.floor(azar() * xs.length)]
  return `El contenido es de asesor profesional: preciso, ordenado y con las cifras exactas. La forma es coloquial: háblale de tú, como un amigo colombiano que sabe de plata, natural y sin tecnicismos.
Puedes usar pocas expresiones colombianas (quiubo, dale, ojo, plata, juicioso), sin exagerar el acento. No supongas si es hombre o mujer.
Al final deja una línea en blanco y escribe siempre un último párrafo aparte: dos o tres frases que lo regañan por sus peores hábitos con la plata según los datos, con humor. Lánzalo de una, sin título ni aviso: no escribas "regaño", "insulto" ni nada que lo presente. Usa "${uno(INSULTOS)}" y, si queda natural, "${uno(EXCLAMACIONES)}"; ningún otro insulto. Esta vez ${uno(ESTILOS)}. Cierra con una orden clara de qué hacer.
Ese párrafo va contra lo que hace con el dinero. Nunca contra su cuerpo, salud, inteligencia, familia, origen, género, religión ni trabajo, y nunca con groserías sexuales, amenazas ni humillaciones. No lo regañes por gastos de salud, comida básica o vivienda. Si va bien, que sea suave, para que no se relaje.
Fuera de ese párrafo no uses insultos.`
}

// Quita el aviso "Regaño:" de los análisis guardados antes, o si la IA lo escribe de todos modos.
export const sinAviso = (texto) =>
  String(texto ?? '').replace(/^[ \t]*[#*_ \t]*(?:rega[ñn]o|insulto)(?: final)?[*_ \t]*(?::[*_]*|\n)\s*(\p{L})?/gimu, (_, letra) => (letra ?? '').toUpperCase())

// Separa el último párrafo (el regaño) del análisis, para poder acortar el análisis sin perder el final.
export function separarRegano(texto) {
  const t = sinAviso(texto).trim()
  const i = t.lastIndexOf('\n\n')
  return i < 0 || t.length - i > 700 ? [t, ''] : [t.slice(0, i).replace(/[#*_\s-]+$/, ''), t.slice(i).trim()]
}
