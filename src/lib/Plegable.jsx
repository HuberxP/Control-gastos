import { useState } from 'react'
import { ChevronDown } from 'lucide-react'

// Tarjeta clara que se abre y se cierra. Recuerda en este dispositivo cómo la dejó el usuario.
export default function Plegable({ id, titulo, Icono, tono = 'azul', cuenta, abierta: inicial = true, children }) {
  const llave = 'cg_plegable_' + id
  const [elegida, setElegida] = useState(() => localStorage.getItem(llave))
  const abierta = elegida === null ? inicial : elegida === '1'
  const alternar = () => { const v = abierta ? '0' : '1'; localStorage.setItem(llave, v); setElegida(v) }
  return (
    <section className={'tarjeta clara' + (abierta ? ' abierta' : '')}>
      <button type="button" className="plegable-cabeza" onClick={alternar} aria-expanded={abierta}>
        <span className={'rotulo ' + tono}><Icono size={18} aria-hidden="true" /> {titulo}</span>
        {cuenta != null && <small className="tenue">{cuenta}</small>}
        <ChevronDown className="flecha" size={20} aria-hidden="true" />
      </button>
      {abierta && <div>{children}</div>}
    </section>
  )
}
