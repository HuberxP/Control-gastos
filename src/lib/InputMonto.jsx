import { useEffect, useRef } from 'react'

// Campo de dinero en pesos colombianos:
// - muestra separador de miles mientras se escribe (1.250.000)
// - el 0 no aparece: si el valor es 0 el campo queda vacío con "0" de marcador
// - abre el teclado numérico en el celular
// - entrega al formulario solo los dígitos, compatible con onChange(e) => e.target.value
const fmt = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })

export const formatearMiles = (v) => {
  if (v === '' || v == null) return ''
  const neg = String(v).trim().startsWith('-')
  const digitos = String(v).split('.')[0].replace(/\D/g, '').replace(/^0+/, '')
  if (!digitos) return neg ? '-' : ''
  return (neg ? '-' : '') + fmt.format(Number(digitos))
}

export default function InputMonto({ value, onChange, min, max, required, permitirNegativo = false, className = '', ...resto }) {
  const ref = useRef(null)
  const mostrado = Number(value) === 0 && !String(value).startsWith('-') ? '' : formatearMiles(value)

  // Validación nativa (min/max/required) aunque el campo sea de texto
  useEffect(() => {
    const n = Number(value)
    let msg = ''
    if (value !== '' && value != null) {
      if (min != null && n < Number(min)) msg = `El valor mínimo es $ ${fmt.format(min)}`
      else if (max != null && n > Number(max)) msg = `El valor máximo es $ ${fmt.format(max)}`
    }
    ref.current?.setCustomValidity(msg)
  }, [value, min, max])

  const cambiar = (e) => {
    const texto = e.target.value
    const neg = permitirNegativo && texto.trim().startsWith('-')
    const digitos = texto.replace(/\D/g, '').replace(/^0+/, '')
    const crudo = digitos ? (neg ? '-' : '') + digitos : neg ? '-' : ''
    onChange?.({ target: { value: crudo === '-' ? '' : crudo } })
  }

  return (
    <div className={'input-dinero ' + className}>
      <span>$</span>
      <input
        ref={ref}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="0"
        value={mostrado}
        onChange={cambiar}
        onFocus={(e) => e.target.select()}
        required={required}
        {...resto}
      />
    </div>
  )
}
