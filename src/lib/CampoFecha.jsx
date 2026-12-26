import { useEffect, useRef, useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { ddmmaaaa } from './format'

// Fecha en formato dd/mm/aaaa: se escribe con máscara o se elige en el calendario del dispositivo.
// El calendario es un <input type="date"> oculto; el texto visible no depende del idioma del navegador.
export default function CampoFecha({ valor, onChange, etiqueta, max }) {
  const [texto, setTexto] = useState(ddmmaaaa(valor))
  const nativa = useRef(null)
  // Solo se sincroniza desde afuera cuando llega una fecha completa distinta (no borra lo que se está escribiendo).
  useEffect(() => { if (valor && ddmmaaaa(valor) !== texto) setTexto(ddmmaaaa(valor)) }, [valor]) // eslint-disable-line react-hooks/exhaustive-deps
  const cambiar = (e) => {
    const d = e.target.value.replace(/\D/g, '').slice(0, 8)
    const t = d.length > 4 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}` : d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d
    setTexto(t)
    if (d.length === 8) {
      const f = `${d.slice(4)}-${d.slice(2, 4)}-${d.slice(0, 2)}`
      const ok = !isNaN(new Date(f + 'T12:00:00Z')) && new Date(f + 'T12:00:00Z').toISOString().slice(0, 10) === f
      onChange(ok && (!max || f <= max) ? f : '')
    } else onChange('')
  }
  const elegir = (e) => { setTexto(ddmmaaaa(e.target.value)); onChange(e.target.value) }
  const abrir = () => { try { nativa.current.showPicker() } catch { nativa.current.focus(); nativa.current.click() } }
  return (
    <div className="campo-fecha">
      <input inputMode="numeric" placeholder="dd/mm/aaaa" aria-label={etiqueta} value={texto} onChange={cambiar} maxLength={10} />
      <input ref={nativa} className="fecha-nativa" type="date" tabIndex={-1} aria-hidden="true" value={valor} max={max} onChange={elegir} />
      <button type="button" className="fecha-boton" onClick={abrir} aria-label={`Abrir calendario: ${etiqueta.toLowerCase()}`}><CalendarDays size={18} aria-hidden="true" /></button>
    </div>
  )
}
