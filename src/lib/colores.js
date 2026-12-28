// Colores de los gráficos. Los de la interfaz están en las variables de src/styles.css;
// aquí van aparte porque Recharts los recibe como atributos.
// COLORES está medido sobre el fondo de las tarjetas (#22304a): contraste de 3:1 o más y tonos
// vecinos que se distinguen también con daltonismo. Respetar el orden al usarlos.
export const COLORES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263']
const RESTO = '#94a3bf'
// Después del octavo se usa gris: repetir un color haría ver iguales dos categorías distintas.
export const colorSerie = (i) => COLORES[i] ?? RESTO

export const INGRESOS = '#0ea5a0'
export const EGRESOS = '#e8685f'
export const LINEA = '#4cc3e8'
export const GRILLA = '#40537a'
export const EJE = '#b3bfd4'
export const TARJETA = '#22304a'
export const tooltip = { contentStyle: { background: '#141e30', border: '1px solid #6b7fa6', borderRadius: 10 }, itemStyle: { color: '#eaeff8' }, labelStyle: { color: '#b3bfd4' }, cursor: { fill: '#2e3f5f', fillOpacity: 0.6 } }

// Avance de un tope: verde, naranja desde el 80 % y rojo al pasarse.
export const colorAvance = (pct) => (pct >= 100 ? 'var(--neg)' : pct > 80 ? 'var(--naranja)' : 'var(--pos)')
