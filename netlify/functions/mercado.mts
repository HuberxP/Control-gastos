import type { Config } from '@netlify/functions'
import { manejarMercado } from '../../server/mercado.js'

// Netlify: adapta la lógica común de server/mercado.js
export default (req: Request) => manejarMercado(req, (k: string) => Netlify.env.get(k))

export const config: Config = { path: '/api/mercado', method: 'POST' }
