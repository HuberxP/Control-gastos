import { useState } from 'react'
import { MessageCircle, Send, Undo2 } from 'lucide-react'
import { cambiarReceta, pedirMercado } from '../../lib/data'

const GUARDADOS = 20 // igual que MAX_CHAT en server/recetas.js

// Charla libre sobre la receta elegida. Si la IA la reformula, la versión nueva reemplaza a la anterior y se puede deshacer.
export default function Charla({ r, hay, puede, permiso, onCambio }) {
  const [mensaje, setMensaje] = useState('')
  const [enviando, setEnviando] = useState('')
  const [anterior, setAnterior] = useState(null)
  const [error, setError] = useState('')
  const chat = r.chat || []

  const enviar = async (e) => {
    e.preventDefault()
    const texto = mensaje.trim()
    if (!texto || enviando) return
    setEnviando(texto); setMensaje(''); setError('')
    try {
      const j = await pedirMercado({ accion: 'ajustar', receta: { nombre: r.nombre, datos: r.datos }, mensaje: texto, hay, chat: chat.map(({ de, texto: t }) => ({ de, texto: t })) })
      const nuevo = [...chat, { de: 'usuario', texto }, { de: 'ia', texto: j.respuesta, ...(j.receta && { receta: true }) }].slice(-GUARDADOS)
      const { nombre, ...datos } = j.receta || {}
      // Los pasos cambian con la receta, así que lo marcado empieza de nuevo.
      await cambiarReceta(r.id, { chat: nuevo, ...(j.receta && { nombre, datos, hechos: [], paso: null }) })
      if (j.receta) setAnterior({ nombre: r.nombre, datos: r.datos, hechos: r.hechos || [], paso: r.paso })
      await onCambio()
    } catch (err) { setError(err.message); setMensaje(texto) }
    setEnviando('')
  }
  const deshacer = async () => {
    setError('')
    try { await cambiarReceta(r.id, { ...anterior, chat: [...chat, { de: 'ia', texto: 'Se volvió a la versión anterior de la receta.' }].slice(-GUARDADOS) }); setAnterior(null); await onCambio() } catch (err) { setError(err.message) }
  }

  return (
    <div className="charla">
      <h4 className="icono-texto"><MessageCircle size={17} aria-hidden="true" /> Pregunte o pida cambios</h4>
      {(chat.length > 0 || enviando) && (
        <ul className="mensajes" aria-live="polite">
          {chat.map((m, n) => <li key={n} className={m.de === 'ia' ? 'de-ia' : 'de-usuario'}>{m.texto}{m.receta && <small className="pos">Receta actualizada</small>}</li>)}
          {enviando && <><li className="de-usuario">{enviando}</li><li className="de-ia tenue">Pensando…</li></>}
        </ul>
      )}
      {anterior && !enviando && <button className="btn-link icono-texto" onClick={deshacer}><Undo2 size={16} aria-hidden="true" /> Volver a la receta anterior</button>}
      {error && <p className="error">{error}</p>}
      {permiso}
      <form className="charla-enviar" onSubmit={enviar}>
        <input value={mensaje} maxLength={500} onChange={(e) => setMensaje(e.target.value)} placeholder="Ej.: no tengo horno, hágala para 4" aria-label="Mensaje sobre la receta" />
        <button className="btn" disabled={!puede || !!enviando || !mensaje.trim()} aria-label="Enviar"><Send size={18} aria-hidden="true" /></button>
      </form>
    </div>
  )
}
