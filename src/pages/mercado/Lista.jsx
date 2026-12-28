import { useState } from 'react'
import { ExternalLink, PackageCheck, Plus, RefreshCw, ShoppingCart, Star, Tag, Trash2 } from 'lucide-react'
import { agregarMercado, borrarDeMercado, getDespensa, getMercado, getPrecios, getRecetas, guardarCompras, guardarPrecios, marcarComprado, pedirMercado } from '../../lib/data'
import { useAsync } from '../../lib/useAsync'
import Cargando from '../../lib/Cargando'
import Plegable from '../../lib/Plegable'
import { money, fechaLarga } from '../../lib/format'
import { DIAS_PRECIO, clave, faltanFavoritas, opciones, totalMercado, ultimasConsultas, verCantidad } from '../../lib/mercado'
import FormProducto from './FormProducto'
import { Permiso, usePreferencia } from './permiso'

const POR_BUSQUEDA = 4 // igual que MAX_PRECIOS en server/mercado.js

export default function Lista() {
  const datos = useAsync(async () => {
    const [lista, despensa, recetas] = await Promise.all([getMercado(), getDespensa(), getRecetas()])
    return { lista, despensa, recetas, consultas: await getPrecios(lista.map((i) => i.clave)) }
  })
  const [ciudad, setCiudad] = usePreferencia('ciudad', '')
  const [acepto, setAcepto] = usePreferencia('permiso', 'no')
  const [anadiendo, setAnadiendo] = useState(false)
  const [progreso, setProgreso] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [error, setError] = useState('')

  if (datos.error) return <p className="error">{datos.error}</p>
  if (!datos.data) return <Cargando filas={5} />
  const { lista, despensa, recetas, consultas } = datos.data
  const favoritas = faltanFavoritas(recetas, despensa, lista)
  const precios = ultimasConsultas(consultas, ciudad)
  const pendientes = lista.filter((i) => !i.comprado)
  const comprados = lista.length - pendientes.length
  const porConsultar = pendientes.filter((i) => !precios[i.clave]?.vigente)
  const { total, con, sin } = totalMercado(pendientes, precios)

  const hacer = async (f, ok = '') => {
    setError(''); setMensaje('')
    try { await f(); setMensaje(ok) } catch (e) { setError(e.message) }
    await datos.reload()
  }
  // De a pocos productos por búsqueda; cada grupo se guarda al llegar, así un fallo no pierde lo anterior.
  const consultar = async (items) => {
    setError(''); setMensaje('')
    let hallados = 0
    try {
      for (let i = 0; i < items.length; i += POR_BUSQUEDA) {
        const grupo = items.slice(i, i + POR_BUSQUEDA)
        setProgreso(`Buscando precios… ${i} de ${items.length}`)
        const r = await pedirMercado({ accion: 'precios', productos: grupo.map((x) => x.nombre), ciudad })
        const filas = grupo.map((x) => ({ clave: x.clave, ciudad: clave(ciudad), resultados: r.precios.filter((p) => clave(p.producto) === x.clave).map(({ producto, ...p }) => p) }))
        hallados += filas.filter((f) => f.resultados.length).length
        await guardarPrecios(filas)
      }
      setMensaje(`Se encontraron precios de ${hallados} de ${items.length} productos.`)
    } catch (e) { setError(e.message) }
    setProgreso('')
    datos.reload()
  }

  return (
    <>
      <div className="fila-entre">
        <p className="tenue">{pendientes.length === 0 ? 'Nada por comprar' : pendientes.length === 1 ? '1 producto por comprar' : `${pendientes.length} productos por comprar`}</p>
        <button className="btn" onClick={() => setAnadiendo(true)}><Plus size={18} aria-hidden="true" /> Añadir producto</button>
      </div>
      {error && <p className="error">{error}</p>}
      {mensaje && <p className="aviso-suave">{mensaje}</p>}
      {lista.length === 0 && <section className="tarjeta vacio"><p>Aquí van los ingredientes que falta comprar para sus comidas. Añádalos uno por uno, desde una receta o desde lo agotado en la despensa.</p></section>}

      {favoritas.length > 0 && (
        <Plegable id="favoritas" titulo="Falta para sus favoritas" Icono={Star} tono="naranja-tono">
          <div className="filas">{favoritas.map(({ receta, faltan }) => (
            <div key={receta.id} className="producto">
              <span className="falta-favorita"><b>{receta.nombre}</b><small className="tenue">{faltan.map((i) => i.nombre + (i.cantidad != null ? ` (${verCantidad(i)})` : '')).join(', ')}</small></span>
              <button className="btn-sec btn-mini" onClick={() => hacer(() => agregarMercado(faltan))} aria-label={`Agregar lo que falta para ${receta.nombre}`}><Plus size={14} aria-hidden="true" /> Agregar</button>
            </div>
          ))}</div>
        </Plegable>
      )}

      {pendientes.length > 0 && (
        <section className="tarjeta stack">
          <div className="fila-entre">
            <h3>Precios en línea</h3>
            {con > 0 && <div className="der"><strong className="total-mercado">{money(total)}</strong><br /><small className="tenue">Aproximado{sin > 0 && ` · ${sin} sin precio`}</small></div>}
          </div>
          <label>Ciudad (opcional)<input value={ciudad} maxLength={60} onChange={(e) => setCiudad(e.target.value)} placeholder="Ej.: Medellín" /></label>
          <Permiso acepto={acepto} setAcepto={setAcepto}>Se envían solo los nombres de los productos y la ciudad. DeepSeek los busca en tiendas en línea.</Permiso>
          <div className="fila">
            <button className="btn" onClick={() => consultar(porConsultar)} disabled={acepto !== 'si' || !!progreso || !porConsultar.length}><Tag size={18} aria-hidden="true" /> {progreso || (porConsultar.length ? `Consultar ${porConsultar.length === 1 ? '1 producto' : `${porConsultar.length} productos`}` : 'Precios al día')}</button>
          </div>
          <small className="tenue">Los precios se guardan {DIAS_PRECIO} días para no gastar tokens. Pueden ser distintos en su tienda: confirme en el enlace antes de comprar.</small>
        </section>
      )}

      {lista.length > 0 && (
        <Plegable id="compras" titulo="Mi lista" Icono={ShoppingCart} tono="verde" cuenta={lista.length === 1 ? '1 producto' : `${lista.length} productos`}>
          <div className="filas">{lista.map((i) => <Item key={i.id} i={i} consulta={precios[i.clave]} puede={acepto === 'si' && !progreso} hacer={hacer} onActualizar={() => consultar([i])} />)}</div>
        </Plegable>
      )}
      {comprados > 0 && <button className="btn" onClick={() => hacer(guardarCompras, 'Lo comprado ya está en la despensa.')}><PackageCheck size={18} aria-hidden="true" /> Pasar {comprados === 1 ? '1 comprado' : `${comprados} comprados`} a la despensa</button>}
      {anadiendo && <FormProducto titulo="Añadir a la lista de compras" productos={despensa} enLista={pendientes} conComida onGuardar={async (p) => { await agregarMercado([p]); datos.reload() }} onClose={() => setAnadiendo(false)} />}
    </>
  )
}

function Item({ i, consulta, puede, hacer, onActualizar }) {
  const [marca, setMarca] = useState(null) // se ve al instante, sin esperar a la red del supermercado
  const marcar = async (comprado) => { setMarca(comprado); await hacer(() => marcarComprado(i.id, comprado)); setMarca(null) }
  const ofertas = i.comprado ? [] : opciones(i, consulta)
  return (
    <div className={'item-mercado' + (i.comprado ? ' comprado' : '')}>
      <div className="fila-entre">
        <label className="check"><input type="checkbox" checked={marca ?? i.comprado} disabled={marca !== null} onChange={(e) => marcar(e.target.checked)} /><span><b>{i.nombre}</b>{i.cantidad != null && <small className="tenue"> · {verCantidad(i)}</small>}{i.para && <small className="tenue para-comida">Para: {i.para}</small>}</span></label>
        <button className="btn-icono" onClick={() => hacer(() => borrarDeMercado(i.id))} aria-label={`Quitar ${i.nombre}`}><Trash2 size={16} aria-hidden="true" /></button>
      </div>
      {!i.comprado && consulta && (
        <div className="ofertas">
          {ofertas.map((o, n) => (
            <a key={n} href={o.url} target="_blank" rel="noopener noreferrer" className="oferta">
              <span><b>{o.tienda}</b> <ExternalLink size={13} aria-hidden="true" /><small className="tenue">{o.presentacion}</small></span>
              <span className="der"><b className={n === 0 ? 'pos' : ''}>{money(o.costo)}</b>
                {o.paquetes > 1 && <small className="tenue">{o.paquetes} × {money(o.precio)}</small>}
                {o.cambio !== 0 && <small className={o.cambio > 0 ? 'neg' : 'pos'}>{o.cambio > 0 ? 'Subió' : 'Bajó'} {money(Math.abs(o.cambio))}</small>}
              </span>
            </a>
          ))}
          <div className="fila-entre"><small className="tenue">{ofertas.length ? 'Consultado' : 'Sin precios en línea. Consultado'} el {fechaLarga(new Date(new Date(consulta.consultado) - 5 * 3600e3).toISOString().slice(0, 10))}</small>
            <button className="btn-link icono-texto" disabled={!puede} onClick={onActualizar}><RefreshCw size={14} aria-hidden="true" /> Actualizar</button></div>
        </div>
      )}
    </div>
  )
}
