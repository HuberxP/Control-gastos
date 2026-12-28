import { useState } from 'react'
import { Plus } from 'lucide-react'
import { leerProductos } from '../../lib/mercado'

// Agregar varios productos de una vez, escritos como en una lista normal. No usa IA.
export default function Agregar({ etiqueta, ejemplo, onAgregar }) {
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const guardar = async (e) => {
    e.preventDefault()
    const items = leerProductos(texto)
    if (!items.length) return setError('Escriba al menos un producto.')
    setOcupado(true); setError('')
    try { await onAgregar(items); setTexto('') } catch (err) { setError(err.message) }
    setOcupado(false)
  }
  return (
    <form className="tarjeta stack" onSubmit={guardar}>
      <label>{etiqueta}<textarea rows={2} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={ejemplo} /></label>
      <small className="tenue">Separe los productos con comas. La cantidad es opcional.</small>
      {error && <p className="error">{error}</p>}
      <div><button className="btn" disabled={ocupado || !texto.trim()}><Plus size={18} aria-hidden="true" /> {ocupado ? 'Agregando…' : 'Agregar'}</button></div>
    </form>
  )
}
