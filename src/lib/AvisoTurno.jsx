import { TriangleAlert } from 'lucide-react'
import { corregirTurno, hora12, minutosTurno } from './horario'
import { horas } from './laboral'

// Avisa cuando un turno dura demasiado y ofrece corregir el AM/PM con un toque.
export default function AvisoTurno({ entrada, salida, onCorregir }) {
  const opciones = corregirTurno({ entrada, salida })
  if (!opciones.length) return null
  return (
    <div className="aviso aviso-turno" role="alert">
      <span><TriangleAlert size={18} aria-hidden="true" /> De {hora12(entrada)} a {hora12(salida)} son {horas(minutosTurno({ entrada, salida }))}. ¿Quiso decir otra hora?</span>
      {opciones.map((o) => (
        <button key={o.campo} type="button" className="btn-sec" onClick={() => onCorregir(o)}>
          {o.campo === 'salida' ? 'Salida' : 'Entrada'} {hora12(o[o.campo])} ({horas(minutosTurno(o))})
        </button>
      ))}
    </div>
  )
}
