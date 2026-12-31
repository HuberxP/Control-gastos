import { supabase } from './supabase'
import { sinAviso } from '../../supabase/functions/alexa/regano.js'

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
    supabase.from('categorias').select('*').order('nombre'),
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
  if (texto) {
    // Entre comillas y escapado: así comas, puntos o paréntesis no rompen el filtro de Supabase.
    const t = `"%${String(texto).replace(/[\\"]/g, (c) => '\\' + c)}%"`
    q = q.or(`descripcion.ilike.${t},lugar.ilike.${t},tercero.ilike.${t}`)
  }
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

// Tono de la IA ('formal' | 'cercano'): lo comparten el Asesor IA, la colilla y Alexa.
export const getTonoIA = async () => check(await supabase.from('ajustes').select('tono_ia').single()).tono_ia

export const guardarTonoIA = async (tono_ia) =>
  check(await supabase.from('ajustes').update({ tono_ia }).eq('id', 1).select('tono_ia').single()).tono_ia

// Análisis de DeepSeek guardados (de la app y de Alexa). Leerlos no envía datos a nadie.
export const getUltimoAnalisis = async () => {
  const a = check(await supabase.from('analisis_ia').select('id,creado,origen,resumen').eq('estado', 'listo').order('creado', { ascending: false }).limit(1).maybeSingle())
  return a && { ...a, resumen: sinAviso(a.resumen) }
}

export const guardarAnalisis = async ({ datos, resumen, modelo }) =>
  check(await supabase.rpc('guardar_analisis_web', { p_datos: datos, p_resumen: resumen, p_modelo: modelo ?? null }))

export const revisarTope = async (categoria_id, monto) =>
  check(await supabase.rpc('revisar_tope', { p_categoria_id: categoria_id, p_monto: monto }))

// ---------- Plan de dinero (ahorro, comidas y libre hasta el próximo pago) ----------
export const getPlan = async () => check(await supabase.rpc('plan_dinero'))
export const getConfigPlan = async () => check(await supabase.from('ajustes').select('cuenta_ahorro_id,categoria_comida_id,ahorro_pct,colchon').eq('id', 1).single())
export const guardarConfigPlan = async (c) => check(await supabase.from('ajustes').update(limpiar(c)).eq('id', 1).select('id').single())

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

// ---------- Metas de ahorro ----------
export const getMetas = async () => check(await supabase.from('metas').select('*').order('activa', { ascending: false }).order('creado'))
export const guardarMeta = async (m) => {
  const { id, creado, ...resto } = limpiar(m)
  return id
    ? check(await supabase.from('metas').update(resto).eq('id', id).select().single())
    : check(await supabase.from('metas').insert(resto).select().single())
}
export const borrarMeta = async (id) => check(await supabase.from('metas').delete().eq('id', id))

// ---------- Gastos e ingresos fijos (recurrentes) ----------
export const getRecurrentes = async () => check(await supabase.from('recurrentes').select('*').order('dia_mes'))
export const getRecurrentesPendientes = async () => check(await supabase.rpc('recurrentes_pendientes'))
export const guardarRecurrente = async (r) => {
  const { id, creado, ultimo_mes, ...resto } = limpiar(r)
  return id
    ? check(await supabase.from('recurrentes').update(resto).eq('id', id).select().single())
    : check(await supabase.from('recurrentes').insert(resto).select().single())
}
export const borrarRecurrente = async (id) => check(await supabase.from('recurrentes').update({ activo: false }).eq('id', id))
export const registrarRecurrente = async (id) => check(await supabase.rpc('registrar_recurrente', { p_id: id, p_origen: 'web' }))

// ---------- Exportar ----------
export const exportarCSV = (filas, nombre = 'movimientos.csv') => {
  const cols = ['fecha', 'tipo', 'monto', 'cuenta', 'cuenta_destino', 'categoria', 'tercero', 'lugar', 'descripcion']
  const esc = (v) => (v == null ? '' : /[",;\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))
  const csv = '\ufeff' + [cols.join(';'), ...filas.map((f) => cols.map((c) => esc(f[c])).join(';'))].join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  a.download = nombre
  a.click()
  URL.revokeObjectURL(a.href)
}

// ---------- Datos completos para análisis avanzado ----------
// Trae TODO el historial (para un uso personal son pocas filas) y las deudas sin agregar.
export const getDatosAnalisis = async () => {
  const [movs, deudas, cuentas, pend] = await Promise.all([
    supabase.from('movimientos').select('id,fecha,tipo,monto,cuenta_id,categoria_id,deuda_id,deuda_rol,recurrente_id,lugar,descripcion').order('fecha'),
    supabase.from('deudas').select('id,direccion,monto_base,fecha,estado'),
    supabase.from('v_cuentas').select('id,saldo_inicial,saldo,activa'),
    supabase.rpc('recurrentes_pendientes'),
  ])
  return { movs: check(movs), deudas: check(deudas), cuentas: check(cuentas), pendientes: check(pend) }
}

// ---------- Jornada laboral ----------
// Trae los turnos de un rango (fechas de Colombia) con un día de margen para turnos que cruzan la medianoche.
export const getMarcaciones = async (desde, hasta) =>
  check(await supabase.from('marcaciones').select('*')
    .gte('entrada', new Date(new Date(`${desde}T00:00:00-05:00`).getTime() - 864e5).toISOString())
    .lte('entrada', `${hasta}T23:59:59-05:00`)
    .order('entrada', { ascending: false }))
export const getTurnoAbierto = async () => check(await supabase.from('marcaciones').select('*').is('salida', null).maybeSingle())
export const marcarEntrada = async () => check(await supabase.from('marcaciones').insert({ entrada: new Date().toISOString(), origen: 'boton' }).select().single())
export const marcarSalida = async (id) => check(await supabase.from('marcaciones').update({ salida: new Date().toISOString() }).eq('id', id).select().single())
export const guardarMarcacion = async (m) => {
  const { id, creado, ...resto } = m
  return id
    ? check(await supabase.from('marcaciones').update(resto).eq('id', id).select().single())
    : check(await supabase.from('marcaciones').insert({ ...resto, origen: 'manual' }).select().single())
}
export const borrarMarcacion = async (id) => check(await supabase.from('marcaciones').delete().eq('id', id))
export const getConfigLaboral = async () => check(await supabase.from('jornada_config').select('*').maybeSingle())
export const guardarConfigLaboral = async (c) => {
  const { actualizado, ...resto } = c
  return check(await supabase.from('jornada_config').upsert({ ...resto, id: 1, actualizado: new Date().toISOString() }).select().single())
}

// ---------- Nómina quincenal (src/lib/nomina.js) ----------
// Todo lo que necesita el cálculo menos las marcaciones: { parametros, opciones, conceptos, ajustes, desfase }.
export const getNomina = async () => {
  const [parametros, conceptos, ajustes, config] = await Promise.all([
    supabase.from('nomina_parametros').select('id,clave,valor,desde'),
    supabase.from('nomina_conceptos').select('id,nombre,tipo,versiones:nomina_concepto_versiones(id,desde,valor,suma_base,aplica,quincenas,activo)').order('id'),
    supabase.from('nomina_ajustes').select('concepto_id,quincena,valor'),
    getConfigLaboral(),
  ])
  return { parametros: check(parametros), conceptos: check(conceptos), ajustes: check(ajustes), opciones: config?.nomina ?? {}, desfase: config?.desfase_pago ?? 1 }
}
export const guardarParametro = async ({ clave, valor, desde }) =>
  check(await supabase.from('nomina_parametros').upsert({ clave, valor, desde }, { onConflict: 'clave,desde' }).select('id').single())
export const borrarParametro = async (id) => check(await supabase.from('nomina_parametros').delete().eq('id', id))
export const guardarConcepto = async ({ id, nombre, tipo, version }) =>
  check(await supabase.rpc('guardar_concepto', { p_id: id ?? null, p_nombre: nombre, p_tipo: tipo, p_version: version }))
export const guardarAjuste = async (concepto_id, quincena, valor) =>
  check(await supabase.from('nomina_ajustes').upsert({ concepto_id, quincena, valor }, { onConflict: 'concepto_id,quincena' }).select('quincena').single())
export const borrarAjuste = async (concepto_id, quincena) => check(await supabase.from('nomina_ajustes').delete().eq('concepto_id', concepto_id).eq('quincena', quincena))
export const cambiarMarcaciones = async (ids, cambios) => check(await supabase.from('marcaciones').update(cambios).in('id', ids))
export const getColilla = async (quincena) => check(await supabase.from('nomina_colillas').select('pagado').eq('quincena', quincena).maybeSingle())?.pagado ?? {}
export const guardarColilla = async (quincena, pagado) => check(await supabase.from('nomina_colillas').upsert({ quincena, pagado }).select('quincena').single())

// ---------- Horario planeado (un registro por día) ----------
export const getHorario = async (desde, hasta) =>
  check(await supabase.from('horario').select('fecha,libre,entrada,salida').gte('fecha', desde).lte('fecha', hasta).order('fecha'))
export const guardarHorario = async (dias) => check(await supabase.from('horario').upsert(dias, { onConflict: 'fecha' }).select('fecha'))
// Guarda solo los días que no existen: si alguno ya tiene horario, se conserva.
export const agregarHorario = async (dias) => check(await supabase.from('horario').upsert(dias, { onConflict: 'fecha', ignoreDuplicates: true }).select('fecha'))
export const borrarHorario = async (fechas) => check(await supabase.from('horario').delete().in('fecha', fechas))

// ---------- PIN de Alexa ----------
// La app solo sabe si hay un PIN: la base guarda su hash y no lo devuelve.
export const tienePinAlexa = async () => check(await supabase.rpc('tiene_pin_alexa'))
export const guardarPinAlexa = async (pin) => check(await supabase.rpc('guardar_pin_alexa', { p_pin: pin }))

// ---------- Despensa, recetas y mercado ----------
export const getDespensa = async () => check(await supabase.from('despensa').select('*').order('nombre'))
export const agregarDespensa = async (items) => check(await supabase.rpc('agregar_despensa', { p_items: items }))
export const guardarProducto = async ({ id, nombre, cantidad, unidad, vence, seccion }) => {
  const { error } = await supabase.from('despensa').update({ nombre, cantidad, unidad, seccion, vence: vence || null }).eq('id', id)
  if (error) throw new Error(error.code === '23505' ? 'Ya hay otro producto con ese nombre.' : error.message)
}
// Agotado: queda en cero, sin borrarlo, para volver a pedirlo después.
export const agotarProducto = async (id) => check(await supabase.from('despensa').update({ cantidad: 0, vence: null }).eq('id', id))
export const borrarProducto = async (id) => check(await supabase.from('despensa').delete().eq('id', id))

export const getMercado = async () => check(await supabase.from('mercado').select('*').order('comprado').order('nombre'))
export const agregarMercado = async (items) => check(await supabase.rpc('agregar_mercado', { p_items: items }))
export const marcarComprado = async (id, comprado) => check(await supabase.from('mercado').update({ comprado }).eq('id', id))
export const borrarDeMercado = async (id) => check(await supabase.from('mercado').delete().eq('id', id))
export const guardarCompras = async () => check(await supabase.rpc('guardar_compras'))

// Primero la elegida y las favoritas, para que nunca queden fuera del límite.
export const getRecetas = async () =>
  check(await supabase.from('recetas').select('*').order('elegida', { ascending: false }).order('favorita', { ascending: false }).order('id', { ascending: false }).limit(60))
export const marcarFavorita = async (id, favorita) => check(await supabase.from('recetas').update({ favorita }).eq('id', id))
export const elegirReceta = async (id) => check(await supabase.rpc('elegir_receta', { p_id: id }))
export const marcarPreparada = async (id) => check(await supabase.rpc('marcar_preparada', { p_id: id }))
export const getPreparadas = async (desde) => check(await supabase.from('recetas_preparadas').select('receta_id,nombre,fecha').gte('fecha', desde).order('fecha', { ascending: false }).limit(100))
// Pasos hechos, charla o una versión nueva de la receta.
export const cambiarReceta = async (id, cambios) => check(await supabase.from('recetas').update(cambios).eq('id', id))
export const guardarRecetas = async (modo, recetas) =>
  check(await supabase.from('recetas').insert(recetas.map(({ nombre, ...datos }) => ({ modo, nombre, datos }))))
export const borrarReceta = async (id) => check(await supabase.from('recetas').delete().eq('id', id))

export const getPrecios = async (claves) =>
  claves.length ? check(await supabase.from('consultas_precios').select('*').in('clave', claves).order('consultado', { ascending: false }).limit(500)) : []
export const guardarPrecios = async (filas) => check(await supabase.from('consultas_precios').insert(filas))

// DeepSeek para recetas y precios, a través de nuestra función del hosting.
export const pedirMercado = async (cuerpo) => {
  const { data } = await supabase.auth.getSession()
  const r = await fetch('/api/mercado', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
    body: JSON.stringify(cuerpo),
  })
  const j = await r.json().catch(() => ({ error: `Error ${r.status}` }))
  if (!r.ok) throw new Error(j.error)
  return j
}
