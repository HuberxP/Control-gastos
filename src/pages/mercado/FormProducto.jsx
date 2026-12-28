import { useState } from 'react'
import { MEDIDAS, SECCIONES, aBase, agotado, clave, verCantidad } from '../../lib/mercado'
import BuscadorTercero from '../../lib/BuscadorTercero'
import CampoFecha from '../../lib/CampoFecha'

const numero = (p) => (p?.cantidad == null ? '' : String(Number(p.cantidad)).replace('.', ','))

// Formulario de producto para la despensa y la lista de compras.
// Con `inicial` edita ese producto; sin él añade: al escribir sugiere los que ya existen o permite crear uno.
export default function FormProducto({ titulo, inicial, productos = [], enLista = [], conVence, conComida, onGuardar, onEliminar, onClose }) {
  const [elegido, setElegido] = useState(inicial?.id ?? '')
  const [nombre, setNombre] = useState(inicial?.nombre ?? '')
  const [seccion, setSeccion] = useState(inicial?.seccion ?? '')
  const [cantidad, setCantidad] = useState(numero(inicial))
  const [medida, setMedida] = useState(inicial?.unidad ?? 'unidad')
  const [vence, setVence] = useState(inicial?.vence ?? '')
  const [para, setPara] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [anadidos, setAnadidos] = useState([])
  const [vuelta, setVuelta] = useState(0) // cambia para vaciar el buscador después de añadir

  const actual = !inicial && productos.find((p) => clave(p.nombre) === clave(nombre))
  const pendiente = !inicial && enLista.find((p) => clave(p.nombre) === clave(nombre))
  const elegir = (id) => {
    setElegido(id)
    const p = productos.find((x) => x.id === id)
    if (p) { setNombre(p.nombre); setSeccion(p.seccion); setMedida(p.unidad) }
  }
  const crear = (n) => { setNombre(n); setElegido('nuevo'); return { id: 'nuevo', nombre: n } }
  const escribir = (t) => { setNombre(t); setElegido('') }

  const guardar = async (seguir) => {
    const n = nombre.trim()
    const medido = aBase(cantidad, medida)
    if (!n) return setError('Escriba el nombre del producto.')
    if (n.length > 80) return setError('El nombre es demasiado largo.')
    if (!(seccion || actual?.seccion)) return setError('Elija dónde se guarda: nevera, alacena u otros.')
    if (!medido) return setError('Escriba la cantidad solo con números, o déjela vacía.')
    if (conComida && medido.cantidad === 0) return setError('Para comprar, la cantidad debe ser mayor que cero, o déjela vacía.')
    setOcupado(true); setError('')
    try {
      await onGuardar({
        ...(inicial && { id: inicial.id }), nombre: actual?.nombre ?? n.charAt(0).toUpperCase() + n.slice(1), seccion: seccion || actual.seccion, ...medido,
        ...(conVence && { vence: medido.cantidad === 0 ? null : vence || null }), ...(conComida && { para: para.trim() || null }),
      })
      if (!seguir) return onClose()
      setAnadidos([...anadidos, actual?.nombre ?? n])
      setElegido(''); setNombre(''); setCantidad(''); setMedida('unidad'); setVence(''); setVuelta(vuelta + 1)
    } catch (e) { setError(e.message) }
    setOcupado(false)
  }

  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); guardar(false) }}>
        <h3>{titulo}</h3>
        {anadidos.length > 0 && <p className="aviso-suave sin-margen" role="status">Añadido: {anadidos.join(', ')}</p>}
        <div className="campo"><span className="campo-titulo">Sección</span>
          <div className="segmentado azul">{Object.entries(SECCIONES).map(([id, texto]) => <button type="button" key={id} className={seccion === id ? 'activo' : ''} aria-pressed={seccion === id} onClick={() => setSeccion(id)}>{texto}</button>)}</div>
        </div>
        {inicial
          ? <label>Nombre<input value={nombre} onChange={(e) => setNombre(e.target.value)} required maxLength={80} /></label>
          : (
            <div className="campo"><span className="campo-titulo">Producto</span>
              <BuscadorTercero key={vuelta} terceros={elegido === 'nuevo' ? [...productos, { id: 'nuevo', nombre }] : productos} valor={elegido} onElegir={elegir} onCrear={crear} onTexto={escribir} placeholder="Escriba el nombre, ej.: Huevos" requerido />
              {pendiente ? <small className="tenue">Ya está en la lista{pendiente.cantidad != null && ` (${verCantidad(pendiente)})`}. Lo que anote se suma.</small>
                : actual && <small className="tenue">{agotado(actual) ? 'Está agotado.' : `En casa: ${verCantidad(actual) || 'sin medir'}.${conVence ? ' Lo que anote se suma.' : ''}`}</small>}
            </div>
          )}
        <div className="cantidad-medida">
          <label>Cantidad (Opcional)<input inputMode="decimal" value={cantidad} onChange={(e) => setCantidad(e.target.value)} placeholder="Sin medir" /></label>
          <div className="chips chips-cat" role="group" aria-label="Medida">{Object.entries(MEDIDAS).map(([id, [, , etiqueta]]) => <button type="button" key={id} className={'chip-opcion' + (medida === id ? ' activo' : '')} aria-pressed={medida === id} onClick={() => setMedida(id)}>{etiqueta}</button>)}</div>
        </div>
        {conVence && <div className="campo"><span className="campo-titulo">Fecha de Vencimiento (Opcional)</span><CampoFecha key={vuelta} valor={vence} onChange={setVence} etiqueta="Fecha de Vencimiento" /></div>}
        {conComida && <label>¿Para Qué Comida? (Opcional)<input value={para} maxLength={120} onChange={(e) => setPara(e.target.value)} placeholder="Ej.: Sancocho del domingo" /></label>}
        {error && <p className="error">{error}</p>}
        <div className="fila-entre">
          {onEliminar ? <button type="button" className="btn-peligro" onClick={async () => { try { await onEliminar(); onClose() } catch (e) { setError(e.message) } }}>Eliminar</button>
            : <button type="button" className="btn-sec" onClick={onClose}>{anadidos.length ? 'Terminar' : 'Cancelar'}</button>}
          <div className="fila">
            {inicial ? <button type="button" className="btn-sec" onClick={onClose}>Cancelar</button> : <button type="button" className="btn-sec" disabled={ocupado} onClick={() => guardar(true)}>Guardar y Otro</button>}
            <button className="btn" disabled={ocupado}>Guardar</button>
          </div>
        </div>
      </form>
    </div>
  )
}
