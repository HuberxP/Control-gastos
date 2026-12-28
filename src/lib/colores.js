// Colores de los gráficos. Los de la interfaz están en las variables de src/styles.css;
// aquí van aparte porque Recharts los recibe como atributos.
// COLORES está medido sobre el fondo de las tarjetas (#182640): contraste de 3:1 o más y tonos
// vecinos que se distinguen también con daltonismo. Respetar el orden al usarlos.
export const COLORES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263']
const RESTO = '#94a3bf'
// Después del octavo se usa gris: repetir un color haría ver iguales dos categorías distintas.
export const colorSerie = (i) => COLORES[i] ?? RESTO

export const INGRESOS = '#0ea5a0'
export const EGRESOS = '#e8685f'
export const LINEA = '#4cc3e8'
export const GRILLA = '#33476d'
export const EJE = '#c0cbde'
export const TARJETA = '#182640'
export const tooltip = { contentStyle: { background: '#05070c', border: '1px solid #7286ad', borderRadius: 10 }, itemStyle: { color: '#ffffff' }, labelStyle: { color: '#c0cbde' }, cursor: { fill: '#24365a', fillOpacity: 0.6 } }

// Avance de un tope: verde, naranja desde el 80 % y rojo al pasarse.
export const colorAvance = (pct) => (pct >= 100 ? 'var(--neg)' : pct > 80 ? 'var(--naranja)' : 'var(--pos)')
