import { useRef } from 'react'
import { ChevronDown, Minus, Plus } from 'lucide-react'

const dos = (n) => String(n).padStart(2, '0')
const HORAS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
const MINUTOS = Array.from({ length: 12 }, (_, i) => i * 5)

// Desplegable corto: abre una rejilla pequeña junto al botón, sin la lista larga del sistema.
// Es un <dialog> modal para que un toque afuera cierre solo la rejilla y no el formulario que está detrás.
function Rejilla({ opciones, valor, texto, onChange, etiqueta, disabled, children }) {
  const boton = useRef(null)
  const panel = useRef(null)
  const cerrar = () => panel.current.close()
  const abrir = () => {
    const p = panel.current
    p.showModal()
    const b = boton.current.getBoundingClientRect()
    const abajo = b.bottom + 6 + p.offsetHeight <= window.innerHeight - 8
    p.style.top = `${Math.max(8, abajo ? b.bottom + 6 : b.top - 6 - p.offsetHeight)}px`
    p.style.left = `${Math.max(8, Math.min(b.left, window.innerWidth - p.offsetWidth - 8))}px`
    ;(p.querySelector('.activo') || p.querySelector('button')).focus()
  }
  const mover = (e) => {
    const paso = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 4, ArrowUp: -4 }[e.key]
    const botones = [...e.currentTarget.querySelectorAll('button')]
    const i = botones.indexOf(document.activeElement)
    if (!paso || i < 0) return
    e.preventDefault()
    botones[i + paso]?.focus()
  }
  return (
    <>
      <button ref={boton} type="button" className="hora-boton" onClick={abrir} disabled={disabled} aria-haspopup="dialog" aria-label={`${etiqueta}: ${texto}`}>
        {texto}<ChevronDown size={14} aria-hidden="true" />
      </button>
      <dialog ref={panel} className="rejilla" aria-label={etiqueta} onClick={(e) => e.target === panel.current && cerrar()}>
        <div className="rejilla-panel">
          <div className="rejilla-opciones" onKeyDown={mover}>
            {opciones.map(([v, t]) => (
              <button key={v} type="button" className={v === valor ? 'activo' : ''} aria-pressed={v === valor} onClick={() => { onChange(v); cerrar() }}>{t}</button>
            ))}
          </div>
          {children?.(cerrar)}
        </div>
      </dialog>
    </>
  )
}

// Hora con hora (1-12), minutos y botones AM/PM. Valor interno en formato 24 h "HH:MM" ('' = vacía).
// `onChange(hora, 'ampm')` avisa cuando lo que se tocó fue AM/PM.
// `opcional` es el texto del botón que deja la hora vacía (ej. "Sin salida").
export default function CampoHora({ valor, onChange, etiqueta, opcional, sinTitulo }) {
  const [h24, m] = valor ? valor.split(':').map(Number) : [null, null]
  const vacia = h24 == null
  const pm = !vacia && h24 >= 12
  const h12 = vacia ? null : ((h24 + 11) % 12) + 1
  const armar = (h, mi, esPm, campo) => onChange(`${dos((h % 12) + (esPm ? 12 : 0))}:${dos(mi ?? 0)}`, campo)
  const minuto = (n) => armar(h12, (n + 60) % 60, pm)
  return (
    <div className="campo campo-hora">
      {!sinTitulo && <span className="campo-titulo">{etiqueta}</span>}
      <div className="hora-fila">
        <Rejilla etiqueta={etiqueta + ' (hora)'} valor={h12} texto={vacia ? '--' : String(h12)} opciones={HORAS.map((x) => [x, x])} onChange={(h) => armar(h, m, pm)}>
          {opcional && ((cerrar) => <button type="button" className={'rejilla-vacia' + (vacia ? ' activo' : '')} aria-pressed={vacia} onClick={() => { onChange(''); cerrar() }}>{opcional}</button>)}
        </Rejilla>
        <span className="hora-sep">:</span>
        <Rejilla etiqueta={etiqueta + ' (minutos)'} valor={m} texto={vacia ? '--' : dos(m)} opciones={MINUTOS.map((x) => [x, dos(x)])} onChange={minuto} disabled={vacia}>
          {() => (
            <div className="rejilla-ajuste">
              <button type="button" onClick={() => minuto(m - 1)} aria-label="Un minuto menos"><Minus size={16} aria-hidden="true" /></button>
              <span aria-live="polite">{vacia ? '--' : dos(m)} min</span>
              <button type="button" onClick={() => minuto(m + 1)} aria-label="Un minuto más"><Plus size={16} aria-hidden="true" /></button>
            </div>
          )}
        </Rejilla>
        <div className="ampm" role="radiogroup" aria-label={etiqueta + ' (a. m. o p. m.)'}>
          {[['AM', false], ['PM', true]].map(([l, v]) => (
            <button key={l} type="button" role="radio" aria-checked={!vacia && pm === v} className={!vacia && pm === v ? 'activo' : ''} onClick={() => armar(h12 || (v ? 12 : 6), m, v, 'ampm')}>{l}</button>
          ))}
        </div>
      </div>
    </div>
  )
}
