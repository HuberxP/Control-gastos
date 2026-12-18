import { useEffect, useState } from 'react'

// Captura el evento del navegador que permite mostrar "Instalar app" (Android/Chrome/Edge).
// En iPhone no existe: allá se instala con Compartir → "Agregar a inicio".
let diferido = null
const oyentes = new Set()
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  diferido = e
  oyentes.forEach((f) => f(true))
})
window.addEventListener('appinstalled', () => { diferido = null; oyentes.forEach((f) => f(false)) })

export const esStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true
export const esIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent)

export function useInstalar() {
  const [disponible, setDisponible] = useState(!!diferido)
  useEffect(() => { oyentes.add(setDisponible); return () => oyentes.delete(setDisponible) }, [])
  const instalar = async () => {
    if (!diferido) return
    diferido.prompt()
    await diferido.userChoice
    diferido = null
    setDisponible(false)
  }
  return { disponible, instalar, instalada: esStandalone(), ios: esIOS() }
}
