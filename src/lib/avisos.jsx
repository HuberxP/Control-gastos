import { useEffect, useState } from 'react'
import { CircleCheck } from 'lucide-react'

// Confirmación breve que aparece abajo después de guardar, aunque el formulario ya se haya cerrado.
const DURA_MS = 2800
let mostrar = () => {}
export const avisar = (texto) => mostrar({ texto, id: Date.now() })

export function Avisos() {
  const [aviso, setAviso] = useState(null)
  useEffect(() => { mostrar = setAviso; return () => { mostrar = () => {} } }, [])
  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), DURA_MS)
    return () => clearTimeout(t)
  }, [aviso])
  return (
    <div className="avisos" role="status" aria-live="polite">
      {aviso && <div key={aviso.id} className="aviso-flotante"><CircleCheck size={20} aria-hidden="true" /> {aviso.texto}</div>}
    </div>
  )
}
