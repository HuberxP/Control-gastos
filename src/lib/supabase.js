import { createClient } from '@supabase/supabase-js'

// Cliente único de Supabase para todo el frontend.
// La clave publicable es pública por diseño: lo que protege tus datos son las
// políticas RLS (solo el email propietario puede leer/escribir).
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!url || !key) {
  console.error('Faltan VITE_SUPABASE_URL o VITE_SUPABASE_PUBLISHABLE_KEY')
}

export const supabase = createClient(url, key)
