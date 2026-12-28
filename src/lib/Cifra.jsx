import { useEffect, useRef } from 'react'

// Valor que se ilumina un momento cuando cambia (no al abrir la sección).
export default function Cifra({ children, className }) {
  const el = useRef(null)
  const previo = useRef(children)
  useEffect(() => {
    if (previo.current === children) return
    previo.current = children
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    el.current.animate([{ color: 'var(--acento)', transform: 'scale(1.05)' }, { transform: 'none' }], { duration: 900, easing: 'ease-out' })
  }, [children])
  return <strong ref={el} className={'cifra ' + (className || '')}>{children}</strong>
}
