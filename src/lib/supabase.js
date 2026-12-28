import { createClient } from '@supabase/supabase-js'
import { seguir } from './actividad'
import { olvidarDatos } from './useAsync'

// Cliente único de Supabase para todo el frontend.
// La clave publicable es pública por diseño: lo que protege tus datos son las
// políticas RLS (solo el email propietario puede leer/escribir).
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!url || !key) {
  console.error('Faltan VITE_SUPABASE_URL o VITE_SUPABASE_PUBLISHABLE_KEY')
}

// Funciones SQL que solo leen, aunque se llamen por POST. Una función que no esté aquí se trata
// como escritura: lo único que pasa es que la siguiente sección se vuelve a cargar completa.
const LECTURAS = ['resumen', 'plan_dinero', 'recurrentes_pendientes', 'revisar_tope', 'tiene_pin_alexa']

// Todas las consultas pasan por aquí: encienden la barra de actividad y, si escriben, descartan lo guardado.
const consultar = async (recurso, opciones) => {
  const ruta = new URL(recurso.url || recurso).pathname
  if (!ruta.startsWith('/rest/')) return fetch(recurso, opciones)
  const lee = ['GET', 'HEAD'].includes(opciones?.method || 'GET') || LECTURAS.some((f) => ruta.endsWith('/rpc/' + f))
  try { return await seguir(fetch(recurso, opciones)) } finally { if (!lee) olvidarDatos() }
}

export const supabase = createClient(url, key, { global: { fetch: consultar } })
