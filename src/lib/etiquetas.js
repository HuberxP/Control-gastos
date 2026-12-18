// Etiquetas legibles para los valores internos de la base de datos.
// La BD guarda claves en minúscula ('egreso', 'pausada'…); la interfaz muestra estos textos.
export const TIPO_MOV = { ingreso: 'Ingreso', egreso: 'Egreso', transferencia: 'Transferencia' }
export const TIPO_CUENTA = { banco: 'Banco', billetera: 'Billetera Digital', efectivo: 'Efectivo', ahorro: 'Ahorro', otro: 'Otro' }
export const ESTADO_DEUDA = { activa: 'Activa', pausada: 'Pausada', saldada: 'Saldada' }
export const TIPO_CAT = { egreso: 'Egreso', ingreso: 'Ingreso' }

// Primera letra en mayúscula (para textos escritos por el usuario: descripciones, lugares, nombres).
export const cap = (s) => (s ? s.charAt(0).toLocaleUpperCase('es-CO') + s.slice(1) : s)
