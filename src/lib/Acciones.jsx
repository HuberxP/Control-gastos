import { Link } from 'react-router-dom'

// Fila de accesos con ícono de color. Siempre en una sola línea, también en el celular.
// items: [{ icono: Componente, texto, color: 'azul' | 'verde' | 'violeta' | 'gris', to | onClick, disabled }]
export default function Acciones({ items }) {
  return (
    <div className="acciones" style={{ '--n': items.length }}>
      {items.map(({ icono: Icono, texto, color, to, onClick, disabled }) => {
        const dentro = <><span className="accion-icono"><Icono size={20} aria-hidden="true" /></span><span>{texto}</span></>
        return to
          ? <Link key={texto} className={'accion ' + color} to={to}>{dentro}</Link>
          : <button key={texto} type="button" className={'accion ' + color} onClick={onClick} disabled={disabled}>{dentro}</button>
      })}
    </div>
  )
}
