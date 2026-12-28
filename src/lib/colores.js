// Colores de los gráficos. Los de la interfaz están en las variables de src/styles.css;
// aquí van aparte porque Recharts los recibe como atributos.
// COLORES está medido sobre el fondo de las tarjetas (#1a2f5a): contraste de 3:1 o más y tonos
// vecinos que se distinguen también con daltonismo. Respetar el orden al usarlos.
export const COLORES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263']
const RESTO = '#8fa3c7'
// Después del octavo se usa gris: repetir un color haría ver iguales dos categorías distintas.
export const colorSerie = (i) => COLORES[i] ?? RESTO

export const INGRESOS = '#0ea5a0'
export const EGRESOS = '#e8685f'
export const LINEA = '#2fd0ff'
export const GRILLA = '#3a5894'
export const EJE = '#b3c5e4'
export const TARJETA = '#1a2f5a'
export const tooltip = { contentStyle: { background: '#0a142b', border: '1px solid #6082be', borderRadius: 10 }, itemStyle: { color: '#f3f7ff' }, labelStyle: { color: '#b3c5e4' }, cursor: { fill: '#264175', fillOpacity: 0.6 } }

// Avance de un tope: verde, naranja desde el 80 % y rojo al pasarse.
export const colorAvance = (pct) => (pct >= 100 ? 'var(--neg)' : pct > 80 ? 'var(--naranja)' : 'var(--pos)')
