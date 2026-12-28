import { manejarMercado } from '../../server/mercado.js'

// Cloudflare Pages Functions: este archivo responde en /api/mercado.
export const onRequestPost = ({ request, env }) => manejarMercado(request, (k) => env[k])
