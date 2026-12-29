// Colores de los gráficos. Los de la interfaz están en las variables de src/styles.css;
// aquí van aparte porque Recharts los recibe como atributos.
// Medidos sobre el fondo de las tarjetas (#26282c), con contraste de 3:1 o más.
// Un solo acento por gráfico: LINEA para el dato que importa y NEUTRO para lo demás.
export const INGRESOS = '#f6c945'
export const EGRESOS = '#d9691a'
export const LINEA = '#f6c945'
export const NEUTRO = '#868a93' // lo que acompaña al dato resaltado
export const GRILLA = '#44474e'
export const EJE = '#cbced4'
export const TARJETA = '#26282c'
export const tooltip = { contentStyle: { background: '#0b0c0d', border: '1px solid #868a93', borderRadius: 10 }, itemStyle: { color: '#ffffff' }, labelStyle: { color: '#cbced4' }, cursor: { fill: '#36393f', fillOpacity: 0.6 } }

// Avance de un tope: amarillo, naranja desde el 80 % y rojo al pasarse.
export const colorAvance = (pct) => (pct >= 100 ? 'var(--neg)' : pct > 80 ? 'var(--pestana)' : 'var(--boton)')
