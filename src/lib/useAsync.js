import { useCallback, useEffect, useRef, useState } from 'react'

// Últimos datos de cada consulta con `clave`, para mostrar una sección al instante al volver a ella
// mientras se actualiza. supabase.js la vacía con cada escritura: nunca se muestra una cifra anterior
// a un cambio hecho en este dispositivo.
const guardados = new Map()
let epoca = 0
export const olvidarDatos = () => { epoca++; guardados.clear() }
const VENCE_MS = 30_000

// Hook mínimo para cargar datos asíncronos con estado de carga/error y recarga.
//  - loading: todavía no hay datos que mostrar para estos parámetros.
//  - reload(): actualiza sin quitar de la pantalla lo que ya se ve.
//  - clave (opcional): conserva los datos entre secciones y los actualiza al volver a la app.
export function useAsync(fn, deps = [], clave) {
  const id = clave && JSON.stringify([clave, ...deps])
  const [state, setState] = useState(() => {
    const g = id && guardados.get(id)
    return { data: g ? g.data : null, error: null, loading: !g }
  })
  const vez = useRef(0)
  const cargado = useRef(0)

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pedir = useCallback(async (alFallar) => {
    const n = ++vez.current
    const e = epoca
    try {
      const data = await fn()
      if (id && e === epoca) guardados.set(id, { data })
      if (n !== vez.current) return // ya se pidió algo más reciente
      cargado.current = Date.now()
      setState({ data, error: null, loading: false })
    } catch (err) {
      if (n === vez.current) setState((s) => alFallar(s, err.message))
    }
  }, [id, ...deps])

  const reload = useCallback(() => pedir((s, error) => ({ ...s, error, loading: false })), [pedir])

  useEffect(() => {
    const g = id && guardados.get(id)
    setState((s) => (g ? { data: g.data, error: null, loading: false } : { ...s, error: null, loading: true }))
    pedir((s, error) => ({ data: null, error, loading: false }))
  }, [id, pedir])

  // Al volver a la app (por ejemplo, después de registrar algo con Alexa) se actualiza sola.
  // Si no hay conexión se deja lo que estaba en pantalla.
  useEffect(() => {
    if (!id) return
    const alVolver = () => {
      if (document.visibilityState === 'visible' && cargado.current && Date.now() - cargado.current > VENCE_MS) pedir((s) => ({ ...s, loading: false }))
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => document.removeEventListener('visibilitychange', alVolver)
  }, [id, pedir])

  return { ...state, reload }
}
