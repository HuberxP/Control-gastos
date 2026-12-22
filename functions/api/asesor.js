import { manejarAsesor } from '../../server/asesor.js'

// Cloudflare Pages Functions: este archivo responde en /api/asesor.
// Las variables (DEEPSEEK_API_KEY, VITE_SUPABASE_URL…) llegan en context.env.
export const onRequestPost = ({ request, env }) => manejarAsesor(request, (k) => env[k])
