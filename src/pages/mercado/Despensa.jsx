import { useState } from 'react'
import { Archive, ChefHat, Plus, Refrigerator, ShoppingBasket } from 'lucide-react'
import { agotarProducto, agregarDespensa, agregarMercado, borrarProducto, getDespensa, getMercado, guardarProducto } from '../../lib/data'
import { useAsync } from '../../lib/useAsync'
import Cargando from '../../lib/Cargando'
import Plegable from '../../lib/Plegable'
import { ddmmaaaa, hoyCO } from '../../lib/format'
import { SECCIONES, agotado, verCantidad } from '../../lib/mercado'
import FormProducto from './FormProducto'

const ICONOS = { nevera: [Refrigerator, 'azul'], alacena: [Archive, 'naranja-tono'], otros: [ShoppingBasket, 'violeta'] }

// Texto y color del vencimiento, solo si está cerca o ya pasó.
const aviso = (vence) => {
  if (!vence) return null
  const d = Math.round((new Date(vence) - new Date(hoyCO())) / 864e5)
  if (d < 0) return ['neg', `Venció el ${ddmmaaaa(vence)}`]
  return [d <= 3 ? 'naranja' : 'tenue', d === 0 ? 'Vence hoy' : d === 1 ? 'Vence mañana' : `Vence el ${ddmmaaaa(vence)}`]
}

export default function Despensa({ irA }) {
  const datos = useAsync(async () => { const [productos, lista] = await Promise.all([getDespensa(), getMercado()]); return { productos, lista } })
  const [form, setForm] = useState(null) // 'nuevo' o el producto que se edita
  const [ocupado, setOcupado] = useState(null)
  const [error, setError] = useState('')
  if (datos.error) return <p className="error">{datos.error}</p>
  if (!datos.data) return <Cargando filas={5} />

  const { productos, lista } = datos.data
  const porComprar = new Set(lista.filter((i) => !i.comprado).map((i) => i.clave))
  const hay = productos.filter((p) => !agotado(p)).length
  const hacer = async (p, f) => {
    setOcupado(p.id); setError('')
    try { await f(); await datos.reload() } catch (e) { setError(e.message) }
    setOcupado(null)
  }

  return (
    <>
      <div className="fila-entre">
        <p className="tenue">{hay === 1 ? '1 producto' : `${hay} productos`} en casa{productos.length > hay && ` · ${productos.length - hay} ${productos.length - hay === 1 ? 'agotado' : 'agotados'}`}</p>
        <div className="fila">
          {hay > 0 && <button className="btn-sec" onClick={() => irA('recetas')}><ChefHat size={18} aria-hidden="true" /> Recetas</button>}
          <button className="btn" onClick={() => setForm('nuevo')}><Plus size={18} aria-hidden="true" /> Añadir Producto</button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {productos.length === 0 && <section className="tarjeta vacio"><p>La despensa está vacía. Añada lo que tiene en la nevera y la alacena, y pida recetas con eso.</p></section>}
      {productos.length > 0 && Object.entries(SECCIONES).map(([id, titulo]) => {
        const [Icono, tono] = ICONOS[id]
        // Lo agotado va al final de su sección.
        const deAqui = productos.filter((p) => p.seccion === id).sort((a, b) => agotado(a) - agotado(b))
        return (
          <Plegable key={id} id={id} titulo={titulo} Icono={Icono} tono={tono} cuenta={deAqui.length === 1 ? '1 producto' : `${deAqui.length} productos`} abierta={deAqui.length > 0}>
            {deAqui.length === 0 && <p className="tenue sin-margen">Sin productos.</p>}
            {deAqui.length > 0 && <div className="filas">{deAqui.map((p) => {
              const fin = agotado(p)
              const a = !fin && aviso(p.vence)
              return (
                <div key={p.id} className={'producto' + (fin ? ' agotado' : '')}>
                  <button className="fila-producto" onClick={() => setForm(p)} aria-label={`Editar ${p.nombre}`}>
                    <span><b>{p.nombre}</b>{a && <small className={a[0]}>{a[1]}</small>}</span>
                    <span className={p.cantidad == null || fin ? 'tenue' : ''}>{fin ? 'Agotado' : verCantidad(p) || 'Sin medir'}</span>
                  </button>
                  {!fin ? <button className="btn-sec btn-mini btn-amarillo" disabled={ocupado === p.id} onClick={() => hacer(p, () => agotarProducto(p.id))} aria-label={`Se acabó ${p.nombre}`}>Se Acabó</button>
                    : porComprar.has(p.clave) ? <button className="btn-sec btn-mini" onClick={() => irA('lista')}>En la Lista</button>
                    : <button className="btn-sec btn-mini" disabled={ocupado === p.id} onClick={() => hacer(p, () => agregarMercado([{ nombre: p.nombre, unidad: p.unidad, seccion: p.seccion }]))} aria-label={`Comprar ${p.nombre}`}>Comprar</button>}
                </div>
              )
            })}</div>}
          </Plegable>
        )
      })}
      {form === 'nuevo' && <FormProducto titulo="Añadir Producto" productos={productos} conVence onGuardar={async (p) => { await agregarDespensa([p]); datos.reload() }} onClose={() => setForm(null)} />}
      {form && form !== 'nuevo' && <FormProducto titulo="Editar Producto" inicial={form} conVence onGuardar={async (p) => { await guardarProducto(p); datos.reload() }} onEliminar={async () => { await borrarProducto(form.id); datos.reload() }} onClose={() => setForm(null)} />}
    </>
  )
}
