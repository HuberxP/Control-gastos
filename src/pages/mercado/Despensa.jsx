import { useState } from 'react'
import { ChefHat } from 'lucide-react'
import { agregarDespensa, borrarProducto, getDespensa, guardarProducto } from '../../lib/data'
import { useAsync } from '../../lib/useAsync'
import { ddmmaaaa, hoyCO } from '../../lib/format'
import { MEDIDAS, aBase, verCantidad } from '../../lib/mercado'
import CampoFecha from '../../lib/CampoFecha'
import Agregar from './Agregar'

// Texto y color del vencimiento, solo si está cerca o ya pasó.
const aviso = (vence) => {
  if (!vence) return null
  const d = Math.round((new Date(vence) - new Date(hoyCO())) / 864e5)
  if (d < 0) return ['neg', `Venció el ${ddmmaaaa(vence)}`]
  return [d <= 3 ? 'naranja' : 'tenue', d === 0 ? 'Vence hoy' : d === 1 ? 'Vence mañana' : `Vence el ${ddmmaaaa(vence)}`]
}

export default function Despensa({ irA }) {
  const productos = useAsync(getDespensa)
  const [editando, setEditando] = useState(null)
  const lista = productos.data || []
  return (
    <>
      <Agregar etiqueta="¿Qué Hay en Casa?" ejemplo="Ej.: 2 libras de arroz, 12 huevos, 1 litro de leche, cebolla" onAgregar={async (items) => { await agregarDespensa(items); productos.reload() }} />
      {productos.error && <p className="error">{productos.error}</p>}
      {!productos.data && productos.loading && <p>Cargando…</p>}
      {productos.data && lista.length === 0 && <section className="tarjeta vacio"><p>La despensa está vacía. Agregue lo que tiene en casa y pida recetas con eso.</p></section>}
      {lista.length > 0 && (
        <>
          <div className="fila-entre">
            <p className="tenue">{lista.length === 1 ? '1 producto' : `${lista.length} productos`} en casa</p>
            <button className="btn-sec" onClick={() => irA('recetas')}><ChefHat size={18} aria-hidden="true" /> Buscar Recetas</button>
          </div>
          <section className="tarjeta">
            {lista.map((p) => {
              const a = aviso(p.vence)
              return (
                <button key={p.id} className="fila-producto" onClick={() => setEditando(p)} aria-label={`Editar ${p.nombre}`}>
                  <span><b>{p.nombre}</b>{a && <small className={a[0]}>{a[1]}</small>}</span>
                  <span className={p.cantidad == null ? 'tenue' : ''}>{verCantidad(p) || 'Sin medir'}</span>
                </button>
              )
            })}
          </section>
        </>
      )}
      {editando && <FormProducto inicial={editando} onClose={() => setEditando(null)} onSaved={() => { setEditando(null); productos.reload() }} />}
    </>
  )
}

function FormProducto({ inicial, onClose, onSaved }) {
  const [nombre, setNombre] = useState(inicial.nombre)
  const [cantidad, setCantidad] = useState(inicial.cantidad == null ? '' : String(Number(inicial.cantidad)).replace('.', ','))
  const [medida, setMedida] = useState(inicial.unidad)
  const [vence, setVence] = useState(inicial.vence || '')
  const [error, setError] = useState('')
  const hacer = async (f) => { try { await f(); onSaved() } catch (e) { setError(e.message) } }
  const guardar = (e) => {
    e.preventDefault()
    const n = cantidad.trim() === '' ? null : Number(cantidad.replace(',', '.'))
    if (n !== null && !(n > 0)) return setError('Escriba una cantidad mayor que cero, o déjela vacía.')
    hacer(() => guardarProducto({ id: inicial.id, nombre: nombre.trim(), vence, ...aBase(n, medida) }))
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>Editar Producto</h3>
        <label>Nombre<input value={nombre} onChange={(e) => setNombre(e.target.value)} required maxLength={80} /></label>
        <label>Cantidad (Opcional)<input inputMode="decimal" value={cantidad} onChange={(e) => setCantidad(e.target.value)} placeholder="Sin medir" /></label>
        <div className="campo"><span className="campo-titulo">Medida</span>
          <div className="chips chips-cat">{Object.entries(MEDIDAS).map(([id, [, , etiqueta]]) => <button type="button" key={id} className={'chip-opcion' + (medida === id ? ' activo' : '')} aria-pressed={medida === id} onClick={() => setMedida(id)}>{etiqueta}</button>)}</div>
        </div>
        <div className="campo"><span className="campo-titulo">Fecha de Vencimiento (Opcional)</span><CampoFecha valor={vence} onChange={setVence} etiqueta="Fecha de Vencimiento" /></div>
        {error && <p className="error">{error}</p>}
        <div className="fila-entre">
          <button type="button" className="btn-peligro" onClick={() => hacer(() => borrarProducto(inicial.id))}>Se Acabó</button>
          <div className="fila"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><button className="btn">Guardar</button></div>
        </div>
      </form>
    </div>
  )
}
