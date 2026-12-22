import type { Config } from '@netlify/functions'
import { manejarAsesor } from '../../server/asesor.js'

// Netlify: adapta la lógica común de server/asesor.js
export default (req: Request) => manejarAsesor(req, (k: string) => Netlify.env.get(k))

export const config: Config = { path: '/api/asesor', method: 'POST' }
