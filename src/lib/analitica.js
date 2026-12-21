// Cálculos financieros puros (sin React) para que sean fáciles de leer y probar.
import { hoyCO } from './format'

const signo = (m) => (m.tipo === 'ingreso' ? 1 : m.tipo === 'egreso' ? -1 : 0) // transferencias no cambian el total

// Patrimonio neto al cierre de cada mes:
// liquidez (saldos iniciales + todos los movimientos) + lo que me deben − lo que debo.
export function seriePatrimonio(movs, deudas, cuentas, meses = 12) {
  const base = cuentas.reduce((s, c) => s + Number(c.saldo_inicial), 0)
  const hoy = hoyCO()
  const cierres = []
  const d = new Date(hoy + 'T12:00:00')
  d.setDate(1)
  d.setMonth(d.getMonth() - (meses - 1))
  for (let i = 0; i < meses; i++) {
    const fin = new Date(d.getFullYear(), d.getMonth() + 1, 0)
    const finStr = fin.toISOString().slice(0, 10) > hoy ? hoy : `${fin.getFullYear()}-${String(fin.getMonth() + 1).padStart(2, '0')}-${String(fin.getDate()).padStart(2, '0')}`
    cierres.push({ ym: finStr.slice(0, 7), hasta: finStr })
    d.setMonth(d.getMonth() + 1)
  }
  return cierres.map(({ ym, hasta }) => {
    let liquidez = base
    const porDeuda = {}
    for (const m of movs) {
      if (m.fecha > hasta) break
      liquidez += signo(m) * Number(m.monto)
      if (m.deuda_id) {
        porDeuda[m.deuda_id] ??= 0
        porDeuda[m.deuda_id] += (m.deuda_rol === 'origen' ? 1 : -1) * Number(m.monto)
      }
    }
    let meDeben = 0, debo = 0
    for (const dd of deudas) {
      if (dd.estado === 'saldada' || dd.fecha > hasta) continue
      const pend = Math.max(0, Number(dd.monto_base) + (porDeuda[dd.id] || 0))
      if (dd.direccion === 'me_deben') meDeben += pend
      else debo += pend
    }
    return { ym, liquidez, meDeben, debo, patrimonio: liquidez + meDeben - debo }
  })
}

// Proyección del mes en curso según el ritmo de gasto variable (sin pagos fijos ni deudas).
export function proyeccionMes(movs, cuentas, pendientes) {
  const hoy = hoyCO()
  const ym = hoy.slice(0, 7)
  const [y, mo, dia] = hoy.split('-').map(Number)
  const diasMes = new Date(y, mo, 0).getDate()
  const delMes = movs.filter((m) => m.fecha.startsWith(ym) && !m.deuda_id)
  const variable = delMes.filter((m) => m.tipo === 'egreso' && !m.recurrente_id).reduce((s, m) => s + Number(m.monto), 0)
  const egresos = delMes.filter((m) => m.tipo === 'egreso').reduce((s, m) => s + Number(m.monto), 0)
  const ingresos = delMes.filter((m) => m.tipo === 'ingreso').reduce((s, m) => s + Number(m.monto), 0)
  // Con muy pocos días usamos el promedio de los últimos 30 días para no exagerar.
  let ritmo = variable / dia
  if (dia < 5) {
    const desde = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)
    ritmo = movs.filter((m) => m.fecha > desde && m.tipo === 'egreso' && !m.deuda_id && !m.recurrente_id).reduce((s, m) => s + Number(m.monto), 0) / 30
  }
  const restantes = diasMes - dia
  const variableRestante = ritmo * restantes
  const fijosEg = pendientes.filter((p) => p.tipo === 'egreso').reduce((s, p) => s + Number(p.monto), 0)
  const fijosIn = pendientes.filter((p) => p.tipo === 'ingreso').reduce((s, p) => s + Number(p.monto), 0)
  const saldo = cuentas.filter((c) => c.activa).reduce((s, c) => s + Number(c.saldo), 0)
  return {
    dia, diasMes, restantes, ritmo, ingresos, egresos,
    egresoProyectado: egresos + variableRestante + fijosEg,
    ingresoProyectado: ingresos + fijosIn,
    saldoActual: saldo,
    saldoFinMes: saldo - variableRestante - fijosEg + fijosIn,
    fijosEg, fijosIn,
  }
}

// Gasto por día de un mes (para el mapa de calor).
export function gastoPorDia(movs, ym) {
  const dias = {}
  for (const m of movs) if (m.fecha.startsWith(ym) && m.tipo === 'egreso' && !m.deuda_id) {
    const d = Number(m.fecha.slice(8, 10))
    dias[d] ??= { total: 0, n: 0 }
    dias[d].total += Number(m.monto)
    dias[d].n++
  }
  return dias
}

// Promedio de gasto por día de la semana (lunes primero).
export function gastoPorDiaSemana(movs, desde) {
  const tot = Array(7).fill(0)
  const fechas = Array.from({ length: 7 }, () => new Set())
  for (const m of movs) if (m.fecha >= desde && m.tipo === 'egreso' && !m.deuda_id) {
    const wd = (new Date(m.fecha + 'T12:00:00').getDay() + 6) % 7
    tot[wd] += Number(m.monto)
    fechas[wd].add(m.fecha)
  }
  // promedio sobre el número de semanas del periodo
  const semanas = Math.max(1, (Date.now() - new Date(desde).getTime()) / (7 * 864e5))
  const nombres = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
  return ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d, i) => ({ dia: d, nombre: nombres[i], promedio: tot[i] / semanas, dias: fechas[i].size }))
}

// Gastos hormiga: compras pequeñas y frecuentes. Agrupa por lugar o descripción.
export function gastosHormiga(movs, desde, umbral, categoriaHormigaId) {
  const chicos = movs.filter((m) => m.fecha >= desde && m.tipo === 'egreso' && !m.deuda_id &&
    (Number(m.monto) <= umbral || m.categoria_id === categoriaHormigaId))
  const grupos = {}
  for (const m of chicos) {
    const clave = (m.lugar || m.descripcion || 'Sin detalle').trim().toLowerCase()
    grupos[clave] ??= { nombre: m.lugar || m.descripcion || 'Sin detalle', total: 0, n: 0 }
    grupos[clave].total += Number(m.monto)
    grupos[clave].n++
  }
  const dias = Math.max(1, (Date.now() - new Date(desde).getTime()) / 864e5)
  const total = chicos.reduce((s, m) => s + Number(m.monto), 0)
  return {
    total, n: chicos.length,
    mensual: (total / dias) * 30.4,
    anual: (total / dias) * 365,
    grupos: Object.values(grupos).sort((a, b) => b.total - a.total),
  }
}
