// Utilidades de formato. Suposición: todo en pesos colombianos (COP), sin decimales.
const cop = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })
export const money = (n) => cop.format(Number(n || 0))

// Fecha para mostrar: «28 de dic». Solo lleva el año cuando no es el actual: «15 de ene de 2027».
export const fechaLarga = (d) =>
  new Date(d + 'T12:00:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'short', ...(d.slice(0, 4) !== hoyCO().slice(0, 4) && { year: 'numeric' }) })

export const nombreMes = (ym) => {
  const [y, m] = ym.split('-').map(Number)
  return new Date(y, m - 1, 15).toLocaleDateString('es-CO', { month: 'short', year: '2-digit' })
}

export const ddmmaaaa = (f) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : '')

// Fecha de hoy en Colombia (UTC-5), formato YYYY-MM-DD.
export const horaCO = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(11, 16)
export const hoyCO = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10)

export const rangoMes = (ym) => {
  const [y, m] = ym.split('-').map(Number)
  const fin = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
  return [`${ym}-01`, fin]
}
