// Colores de los gráficos. Los de la interfaz están en las variables de src/styles.css;
// aquí van aparte porque Recharts los recibe como atributos.
// Medidos sobre el fondo de las tarjetas (#182640), con contraste de 3:1 o más.
// Un solo acento por gráfico: LINEA para el dato que importa y NEUTRO para lo demás.
export const INGRESOS = '#0ea5a0'
export const EGRESOS = '#e8685f'
export const LINEA = '#4cc3e8'
export const NEUTRO = '#6b80ab' // lo que acompaña al dato resaltado
export const GRILLA = '#33476d'
export const EJE = '#c0cbde'
export const TARJETA = '#182640'
export const tooltip = { contentStyle: { background: '#05070c', border: '1px solid #7286ad', borderRadius: 10 }, itemStyle: { color: '#ffffff' }, labelStyle: { color: '#c0cbde' }, cursor: { fill: '#24365a', fillOpacity: 0.6 } }

// Avance de un tope: verde, naranja desde el 80 % y rojo al pasarse.
export const colorAvance = (pct) => (pct >= 100 ? 'var(--neg)' : pct > 80 ? 'var(--naranja)' : 'var(--pos)')
