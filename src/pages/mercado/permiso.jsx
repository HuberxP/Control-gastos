import { useState } from 'react'

// Preferencias de esta sección, guardadas solo en este navegador.
export function usePreferencia(nombre, inicial) {
  const [valor, setValor] = useState(() => localStorage.getItem('esx_mercado_' + nombre) ?? inicial)
  return [valor, (v) => { localStorage.setItem('esx_mercado_' + nombre, v); setValor(v) }]
}

// Autorización para enviar datos a DeepSeek: se recuerda y se puede quitar cuando se quiera.
export function Permiso({ acepto, setAcepto, children }) {
  return (
    <>
      <label className="check"><input type="checkbox" checked={acepto === 'si'} onChange={(e) => setAcepto(e.target.checked ? 'si' : 'no')} /> Autorizo el envío de estos datos a DeepSeek.</label>
      <small className="tenue">{children}</small>
    </>
  )
}
