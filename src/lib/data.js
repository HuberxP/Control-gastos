import { supabase } from './supabase'

// Capa de acceso a datos: todas las lecturas/escrituras pasan por aquí.
// Así, si mañana migramos a un backend Express propio, solo cambia este archivo.

const check = ({ data, error }) => {
  if (error) throw new Error(error.message)
  return data
}

export const getResumen = async () => check(await supabase.rpc('resumen'))

export const getCatalogos = async () => {
  const [cuentas, categorias, terceros] = await Promise.all([
    supabase.from('v_cuentas').select('*').order('orden'),
    supabase.from('categorias').select('*').eq('activa', true).order('nombre'),
    supabase.from('terceros').select('*').eq('activo', true).order('nombre'),
  ])
  return { cuentas: check(cuentas), categorias: check(categorias), terceros: check(terceros) }
}

export const getMovimientos = async ({ desde, hasta, tipo, categoria_id, cuenta_id, texto } = {}) => {
  let q = supabase.from('v_movimientos').select('*').order('fecha', { ascending: false }).order('id', { ascending: false })
  if (desde) q = q.gte('fecha', desde)
  if (hasta) q = q.lte('fecha', hasta)
  if (tipo) q = q.eq('tipo', tipo)
  if (categoria_id) q = q.eq('categoria_id', categoria_id)
  if (cuenta_id) q = q.or(`cuenta_id.eq.${cuenta_id},cuenta_destino_id.eq.${cuenta_id}`)
  if (texto) q = q.or(`descripcion.ilike.%${texto}%,lugar.ilike.%${texto}%`)
  return check(await q.limit(1000))
}

const limpiar = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, v === '' ? null : v]))

export const guardarMovimiento = async (mov) => {
  const { id, ...resto } = limpiar(mov)
  const fila = { ...resto, origen: id ? undefined : 'web' }
  if (fila.tipo !== 'transferencia') fila.cuenta_destino_id = null
  if (fila.tipo === 'transferencia') fila.categoria_id = null
  return id
    ? check(await supabase.from('movimientos').update(fila).eq('id', id).select().single())
    : check(await supabase.from('movimientos').insert(fila).select().single())
}

export const borrarMovimiento = async (id) => check(await supabase.from('movimientos').delete().eq('id', id))

export const getDeudas = async () => check(await supabase.from('v_deudas').select('*').order('fecha', { ascending: false }))

export const guardarDeuda = async (d) => {
  const { id, ...resto } = limpiar(d)
  return id
    ? check(await supabase.from('deudas').update(resto).eq('id', id).select().single())
    : check(await supabase.from('deudas').insert(resto).select().single())
}

export const guardarTercero = async (nombre) =>
  check(await supabase.from('terceros').insert({ nombre }).select().single())

export const guardarCuenta = async (c) => {
  const { id, saldo, ...resto } = limpiar(c)
  return id
    ? check(await supabase.from('cuentas').update(resto).eq('id', id).select().single())
    : check(await supabase.from('cuentas').insert(resto).select().single())
}

export const guardarCategoria = async (c) => {
  const { id, ...resto } = limpiar(c)
  return id
    ? check(await supabase.from('categorias').update(resto).eq('id', id).select().single())
    : check(await supabase.from('categorias').insert(resto).select().single())
}

export const revisarTope = async (categoria_id, monto) =>
  check(await supabase.rpc('revisar_tope', { p_categoria_id: categoria_id, p_monto: monto }))

// Totales por mes de los últimos N meses (ingresos vs egresos, sin movimientos de deudas).
export const getHistorialMensual = async (meses = 12) => {
  const d = new Date()
  d.setMonth(d.getMonth() - (meses - 1), 1)
  const desde = d.toISOString().slice(0, 8) + '01'
  const filas = check(
    await supabase.from('movimientos').select('fecha,tipo,monto,categoria_id,deuda_id').gte('fecha', desde).is('deuda_id', null)
  )
  return filas
}
