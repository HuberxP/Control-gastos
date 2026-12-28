import { useRef, useState } from 'react'
import { avisar } from './avisos'

// Estado de un formulario que guarda: evita el doble toque (que registraría dos veces),
// muestra el error si falla y confirma si sale bien.
//   const { ocupado, error, guardar } = useGuardar()
//   guardar(async () => { await guardarMeta(m); onSaved() }, 'Meta Guardada')
export function useGuardar() {
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const enCurso = useRef(false)
  const guardar = async (accion, confirmacion) => {
    if (enCurso.current) return
    enCurso.current = true
    setOcupado(true); setError('')
    try {
      await accion()
      if (confirmacion) avisar(confirmacion)
    } catch (e) { setError(e.message) } finally { enCurso.current = false; setOcupado(false) }
  }
  return { ocupado, error, setError, guardar }
}

// Botón principal de un formulario: mientras guarda muestra que está trabajando y no se puede repetir.
export function BotonGuardar({ ocupado, disabled, children, ...resto }) {
  return (
    <button className="btn" disabled={ocupado || disabled} aria-busy={ocupado || undefined} {...resto}>
      {ocupado && <span className="giro" aria-hidden="true" />}{children}
    </button>
  )
}
