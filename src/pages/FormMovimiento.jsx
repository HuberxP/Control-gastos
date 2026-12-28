import { useEffect, useMemo, useState } from 'react'
import { guardarMovimiento, borrarMovimiento, revisarTope, guardarTercero, guardarCategoria, getDeudas, guardarDeuda } from '../lib/data'
import { BriefcaseBusiness, HandCoins, Handshake, Plus, ReceiptText, ShoppingCart, Tag, Users, X } from 'lucide-react'
import { money, hoyCO } from '../lib/format'
import { TIPO_MOV } from '../lib/etiquetas'
import { BancoLogo } from '../lib/bancos'
import InputMonto from '../lib/InputMonto'
import { useGuardar, BotonGuardar } from '../lib/guardar'
import BuscadorTercero from '../lib/BuscadorTercero'

// ¿Por qué se movió el dinero? Define si el movimiento afecta una deuda.
//  - Egreso + Préstamo  → yo presto: nace una cuenta POR COBRAR (me_deben, origen)
//  - Ingreso + Préstamo → me prestan: nace una cuenta POR PAGAR (debo, origen)
//  - Egreso + Pago de Deuda  → abono a algo que debo (debo, abono)
//  - Ingreso + Cobro de Deuda → me pagan algo que me deben (me_deben, abono)
const MOTIVOS = {
  egreso: [
    { id: 'propio', Icono: ShoppingCart, nombre: 'Gasto propio', ayuda: 'Compras, servicios y gastos del día a día.' },
    { id: 'prestamo', Icono: Handshake, nombre: 'Préstamo', ayuda: 'Le presta dinero a alguien. Quedará en Deudas → Por cobrar.' },
    { id: 'familia', Icono: Users, nombre: 'Regalo a familiar', ayuda: 'Dinero enviado a su familia, sin esperar devolución.' },
    { id: 'pago', Icono: ReceiptText, nombre: 'Pago de deuda', ayuda: 'Abona a algo que usted debe.' },
  ],
  ingreso: [
    { id: 'propio', Icono: BriefcaseBusiness, nombre: 'Ingreso propio', ayuda: 'Nómina, ventas, trabajos o cualquier ingreso suyo.' },
    { id: 'prestamo', Icono: Handshake, nombre: 'Préstamo recibido', ayuda: 'Alguien le presta dinero. Quedará en Deudas → Por pagar.' },
    { id: 'cobro', Icono: HandCoins, nombre: 'Cobro de deuda', ayuda: 'Alguien le paga lo que le debía.' },
  ],
}
const DIRECCION = { prestamo: { egreso: 'me_deben', ingreso: 'debo' }, pago: { egreso: 'debo' }, cobro: { ingreso: 'me_deben' } }
const ICONOS_RAPIDOS = ['🏷️', '🍽️', '🚌', '⛽', '💊', '🎁', '📱', '☕', '🛒', '🎬', '🐶', '💡', '💼', '📈']

const motivoInicial = (m) => {
  if (!m.deuda_id) return m.categoria_nombre === 'Familia' && m.tipo === 'egreso' ? 'familia' : 'propio'
  if (m.deuda_rol === 'origen') return 'prestamo'
  return m.tipo === 'egreso' ? 'pago' : 'cobro'
}

export default function FormMovimiento({ inicial, cat, onClose, onSaved }) {
  const catFamilia = cat.categorias.find((c) => c.nombre.toLowerCase() === 'familia')
  const [m, setM] = useState(() => ({
    ...inicial,
    cuenta_id: inicial.cuenta_id || cat.cuentas.find((c) => c.activa)?.id || '',
    categoria_nombre: cat.categorias.find((c) => c.id === inicial.categoria_id)?.nombre,
  }))
  const [motivo, setMotivo] = useState(() => motivoInicial({ ...inicial, categoria_nombre: cat.categorias.find((c) => c.id === inicial.categoria_id)?.nombre }))
  const [deudas, setDeudas] = useState([])
  const [deudaElegida, setDeudaElegida] = useState(inicial.deuda_id ? String(inicial.deuda_id) : 'nueva')
  const [terceros, setTerceros] = useState(cat.terceros)
  const [categorias, setCategorias] = useState(cat.categorias)
  const [nuevaCat, setNuevaCat] = useState(null)
  const { ocupado: guardando, error, setError, guardar: enviar } = useGuardar()
  const [aviso, setAviso] = useState('')
  const esDeudaExistente = !!inicial.id && !!inicial.deuda_id // al editar, el vínculo con la deuda no se cambia

  useEffect(() => { getDeudas().then(setDeudas).catch(() => {}) }, [])

  const set = (k) => (e) => setM({ ...m, [k]: e.target.value })
  const motivos = MOTIVOS[m.tipo] || []
  const motivoActual = motivos.find((x) => x.id === motivo)
  const direccion = DIRECCION[motivo]?.[m.tipo]
  const usaDeuda = !!direccion
  const usaCategoria = m.tipo !== 'transferencia' && (motivo === 'propio' || motivo === 'familia')
  const requiereTercero = usaDeuda || motivo === 'familia'
  const cats = categorias.filter((c) => c.tipo === m.tipo && (c.activa || String(c.id) === String(m.categoria_id)))

  // Deudas candidatas: misma dirección, no saldadas y (si ya eligió persona) de esa persona
  const deudasCandidatas = useMemo(() => deudas.filter((d) => d.direccion === direccion && d.estado !== 'saldada' &&
    (!m.tercero_id || String(d.tercero_id) === String(m.tercero_id))), [deudas, direccion, m.tercero_id])

  // Un abono nuevo no puede superar lo pendiente (la base de datos también lo valida).
  const deudaAbonada = motivo !== 'prestamo' && !esDeudaExistente ? deudas.find((d) => String(d.id) === String(deudaElegida)) : null
  const maxAbono = deudaAbonada ? Number(deudaAbonada.pendiente) : undefined

  const cambiarTipo = (tipo) => { setM({ ...m, tipo, categoria_id: '' }); setMotivo('propio'); setDeudaElegida('nueva') }
  const cambiarMotivo = (id) => {
    setMotivo(id)
    setDeudaElegida(id === 'prestamo' ? 'nueva' : '')
    setM({ ...m, categoria_id: id === 'familia' ? catFamilia?.id || '' : id === 'propio' ? m.categoria_id : '' })
  }

  const chequearTope = async (categoria_id, monto) => {
    setAviso('')
    if (m.tipo !== 'egreso' || !categoria_id || !monto || m.id) return
    const t = await revisarTope(Number(categoria_id), Number(monto)).catch(() => null)
    if (t?.superado) setAviso(`Atención: con este gasto, ${t.categoria} alcanza ${money(t.nuevo_total)} y supera su tope mensual de ${money(t.tope)}.`)
  }

  const crearTercero = async (nombre) => {
    try { const t = await guardarTercero(nombre); setTerceros([...terceros, t].sort((a, b) => a.nombre.localeCompare(b.nombre))); cat.terceros.push(t); return t }
    catch (err) { setError(err.message) }
  }

  const crearCategoria = async () => {
    if (!nuevaCat?.nombre?.trim()) return
    try {
      const c = await guardarCategoria({ nombre: nuevaCat.nombre.trim().replace(/^./, (x) => x.toUpperCase()), icono: nuevaCat.icono, tipo: m.tipo, activa: true })
      setCategorias([...categorias, c]); cat.categorias.push(c)
      setM({ ...m, categoria_id: c.id }); setNuevaCat(null)
    } catch (err) { setError(err.message) }
  }

  const guardar = (e) => {
    e.preventDefault()
    setError('')
    if (!Number(m.monto)) return setError('Ingrese el monto.')
    if (!m.cuenta_id) return setError('Seleccione una cuenta.')
    if (m.tipo === 'transferencia' && !m.cuenta_destino_id) return setError('Seleccione la cuenta de destino.')
    if (requiereTercero && !m.tercero_id && !esDeudaExistente) return setError(motivo === 'familia' ? 'Indique a qué familiar le envió el dinero.' : 'Indique la persona o entidad.')
    if ((motivo === 'pago' || motivo === 'cobro') && !deudaElegida && !esDeudaExistente) return setError('Seleccione la deuda a la que corresponde este pago.')
    enviar(async () => {
      let deuda_id = null, deuda_rol = null
      if (esDeudaExistente) { deuda_id = inicial.deuda_id; deuda_rol = inicial.deuda_rol }
      else if (usaDeuda) {
        deuda_rol = motivo === 'prestamo' ? 'origen' : 'abono'
        if (deudaElegida === 'nueva' || !deudaElegida) {
          const d = await guardarDeuda({ tercero_id: m.tercero_id, direccion, monto_base: 0, fecha: m.fecha, estado: 'activa', descripcion: m.descripcion || 'Préstamo' })
          deuda_id = d.id
        } else deuda_id = Number(deudaElegida)
      }
      const { cuenta, cuenta_destino, categoria, tercero, deuda_direccion, creado, usuario, origen, categoria_nombre, ...fila } = m
      await guardarMovimiento({
        ...fila,
        monto: Number(m.monto),
        categoria_id: usaCategoria ? m.categoria_id : null,
        deuda_id, deuda_rol,
      })
      onSaved()
    }, m.id ? 'Movimiento actualizado' : `Movimiento guardado: ${money(m.monto)}`)
  }

  const borrar = () => {
    if (!confirm('¿Desea eliminar este movimiento? Esta acción no se puede deshacer.')) return
    enviar(async () => { await borrarMovimiento(m.id); onSaved() }, 'Movimiento eliminado')
  }

  const chipsCuenta = ({ campo, excluir }) => (
    <div className="chips">
      {cat.cuentas.filter((c) => c.activa && String(c.id) !== String(excluir)).map((c) => (
        <button type="button" key={c.id} className={'chip-opcion' + (String(m[campo]) === String(c.id) ? ' activo' : '')} onClick={() => setM({ ...m, [campo]: c.id })}>
          <BancoLogo banco={c.banco} color={c.color} nombre={c.nombre} size={22} />{c.nombre}
        </button>
      ))}
    </div>
  )

  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar} noValidate>
        <h3>{m.id ? 'Editar movimiento' : 'Nuevo movimiento'}</h3>

        <div className="segmentado">
          {['egreso', 'ingreso', 'transferencia'].map((t) => (
            <button type="button" key={t} disabled={esDeudaExistente && t !== m.tipo} className={m.tipo === t ? 'activo' : ''} onClick={() => cambiarTipo(t)}>{TIPO_MOV[t]}</button>
          ))}
        </div>

        <label>Monto (COP)
          <InputMonto className="input-monto" min={1} max={maxAbono} value={m.monto} onChange={set('monto')} onBlur={() => usaCategoria && chequearTope(m.categoria_id, m.monto)} autoFocus />
        </label>

        {m.tipo !== 'transferencia' && (
          <div className="campo">
            <span className="campo-titulo">{m.tipo === 'egreso' ? '¿Para qué fue este dinero?' : '¿De dónde viene este dinero?'}</span>
            {esDeudaExistente ? (
              <p className="aviso-suave">{motivoActual?.nombre} · Vinculado a una deuda (no se puede cambiar al editar).</p>
            ) : (
              <>
                <div className="motivos">
                  {motivos.map((x) => (
                    <button type="button" key={x.id} className={'motivo' + (motivo === x.id ? ' activo' : '')} onClick={() => cambiarMotivo(x.id)}>
                      <x.Icono size={22} aria-hidden="true" />{x.nombre}
                    </button>
                  ))}
                </div>
                <small className="tenue">{motivoActual?.ayuda}</small>
              </>
            )}
          </div>
        )}

        {requiereTercero && !esDeudaExistente && (
          <div className="campo">
            <span className="campo-titulo">{motivo === 'familia' ? 'Familiar' : motivo === 'prestamo' && m.tipo === 'egreso' ? '¿A quién le prestó?' : motivo === 'prestamo' ? '¿Quién le prestó?' : motivo === 'pago' ? '¿A quién le pagó?' : '¿Quién le pagó?'}</span>
            <BuscadorTercero terceros={terceros} valor={m.tercero_id} requerido onElegir={(id) => { setM({ ...m, tercero_id: id }); if (motivo !== 'prestamo') setDeudaElegida('') }} onCrear={crearTercero} />
          </div>
        )}

        {usaDeuda && !esDeudaExistente && m.tercero_id && (
          <div className="campo">
            <span className="campo-titulo">{motivo === 'prestamo' ? 'Registrar en' : 'Deuda que se abona'}</span>
            <div className="chips">
              {motivo === 'prestamo' && (
                <button type="button" className={'chip-opcion' + (deudaElegida === 'nueva' ? ' activo' : '')} onClick={() => setDeudaElegida('nueva')}><Plus size={16} aria-hidden="true" /> Nueva deuda</button>
              )}
              {deudasCandidatas.map((d) => (
                <button type="button" key={d.id} className={'chip-opcion' + (deudaElegida === String(d.id) ? ' activo' : '')} onClick={() => setDeudaElegida(String(d.id))}>
                  {d.descripcion || 'Deuda'} · {money(d.pendiente)}{d.estado === 'pausada' ? ' (Pausada)' : ''}
                </button>
              ))}
            </div>
            {motivo !== 'prestamo' && deudasCandidatas.length === 0 && <small className="error">Esta persona no tiene deudas pendientes en esa dirección.</small>}
            {motivo === 'prestamo' && deudasCandidatas.length > 0 && <small className="tenue">Puede sumarlo a una deuda existente con esta persona o crear una nueva.</small>}
          </div>
        )}

        <div className="campo">
          <span className="campo-titulo">{m.tipo === 'transferencia' ? 'Cuenta de origen' : m.tipo === 'egreso' ? 'Sale de la cuenta' : 'Entra a la cuenta'}</span>
          {chipsCuenta({ campo: 'cuenta_id' })}
        </div>
        {m.tipo === 'transferencia' && (
          <div className="campo">
            <span className="campo-titulo">Cuenta de destino</span>
            {chipsCuenta({ campo: 'cuenta_destino_id', excluir: m.cuenta_id })}
          </div>
        )}

        {usaCategoria && motivo !== 'familia' && (
          <div className="campo">
            <span className="campo-titulo">Categoría</span>
            <div className="chips chips-cat">
              {cats.map((c) => (
                <button type="button" key={c.id} className={'chip-opcion' + (String(m.categoria_id) === String(c.id) ? ' activo' : '')}
                  onClick={() => { const v = String(m.categoria_id) === String(c.id) ? '' : c.id; setM({ ...m, categoria_id: v }); chequearTope(v, m.monto) }}>
                  {c.icono ? <span>{c.icono}</span> : <Tag size={16} aria-hidden="true" />}{c.nombre}
                </button>
              ))}
              {!nuevaCat && <button type="button" className="chip-opcion chip-nueva" onClick={() => setNuevaCat({ nombre: '', icono: '🏷️' })}><Plus size={16} aria-hidden="true" /> Nueva categoría</button>}
            </div>
            {nuevaCat && (
              <div className="nueva-cat">
                <div className="iconos-grid">
                  {ICONOS_RAPIDOS.map((i) => <button type="button" key={i} className={nuevaCat.icono === i ? 'activo' : ''} onClick={() => setNuevaCat({ ...nuevaCat, icono: i })}>{i}</button>)}
                </div>
                <div className="fila">
                  <input autoFocus placeholder={`Nombre de la categoría de ${m.tipo === 'egreso' ? 'gasto' : 'ingreso'}`} value={nuevaCat.nombre}
                    onChange={(e) => setNuevaCat({ ...nuevaCat, nombre: e.target.value })}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); crearCategoria() } }} style={{ flex: 1, width: 'auto' }} />
                  <button type="button" className="btn" onClick={crearCategoria}>Crear</button>
                  <button type="button" className="btn-sec" onClick={() => setNuevaCat(null)} aria-label="Cancelar"><X size={18} aria-hidden="true" /></button>
                </div>
              </div>
            )}
          </div>
        )}

        {motivo === 'propio' && m.tipo !== 'transferencia' && (
          <details className="opcional" open={!!m.tercero_id}>
            <summary>Persona o entidad (opcional)</summary>
            <BuscadorTercero terceros={terceros} valor={m.tercero_id} onElegir={(id) => setM({ ...m, tercero_id: id })} onCrear={crearTercero} />
          </details>
        )}

        <div className="grid-2">
          <label>Fecha<input type="date" value={m.fecha} onChange={set('fecha')} required /></label>
          <label>Descripción<input value={m.descripcion || ''} onChange={set('descripcion')} placeholder={motivo === 'prestamo' ? 'Ej.: Préstamo para el arriendo' : 'Ej.: Almuerzo en D1'} /></label>
        </div>

        {aviso && <p className="aviso">{aviso}</p>}
        {error && <p className="error">{error}</p>}
        <div className="fila-entre">
          {m.id ? <button type="button" className="btn-peligro" disabled={guardando} onClick={borrar}>Eliminar</button> : <span />}
          <div className="fila"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><BotonGuardar ocupado={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</BotonGuardar></div>
        </div>
      </form>
    </div>
  )
}
