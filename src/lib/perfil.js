// Perfil para la IA (quién eres, metas, contexto). SUPOSICIÓN v1: se guarda solo
// en este navegador (localStorage), no en Supabase. Más adelante pasa a una tabla.
const KEY = 'cg_perfil_ia'
export const perfilVacio = { sobre_mi: '', metas: '' }
export const leerPerfil = () => {
  // El tono ya no va aquí: vive en Supabase (ajustes.tono_ia) para que Alexa también lo use.
  const { tono: _, ...perfil } = JSON.parse(localStorage.getItem(KEY) || '{}')
  return { ...perfilVacio, ...perfil }
}
export const guardarPerfil = (p) => localStorage.setItem(KEY, JSON.stringify(p))
