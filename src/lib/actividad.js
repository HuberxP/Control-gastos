import { useSyncExternalStore } from 'react'

// Consultas en curso con la base de datos. App muestra una barra fina arriba mientras haya alguna.
let enCurso = 0
const oyentes = new Set()
const cambiar = (n) => { enCurso += n; oyentes.forEach((f) => f()) }
const suscribir = (f) => { oyentes.add(f); return () => oyentes.delete(f) }

export const seguir = async (promesa) => {
  cambiar(1)
  try { return await promesa } finally { cambiar(-1) }
}
export const useActividad = () => useSyncExternalStore(suscribir, () => enCurso > 0)
