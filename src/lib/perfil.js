// Perfil para la IA (quién eres, metas, contexto). SUPOSICIÓN v1: se guarda solo
// en este navegador (localStorage), no en Supabase. Más adelante pasa a una tabla.
const KEY = 'cg_perfil_ia'
export const perfilVacio = { sobre_mi: '', metas: '', tono: 'Profesional, directo y práctico' }
export const leerPerfil = () => ({ ...perfilVacio, ...JSON.parse(localStorage.getItem(KEY) || '{}') })
export const guardarPerfil = (p) => localStorage.setItem(KEY, JSON.stringify(p))
