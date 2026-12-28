import { useSearchParams } from 'react-router-dom'
import { ChefHat, Refrigerator, ShoppingCart } from 'lucide-react'
import Despensa from './mercado/Despensa'
import Recetas from './mercado/Recetas'
import Lista from './mercado/Lista'

const PESTANAS = [
  ['despensa', Refrigerator, 'Despensa', Despensa],
  ['recetas', ChefHat, 'Recetas', Recetas],
  ['lista', ShoppingCart, 'Lista de compras', Lista],
]

// Despensa y Mercado: qué hay en casa, qué cocinar con eso y qué falta comprar.
export default function Mercado() {
  const [params, setParams] = useSearchParams()
  const [pestana, , , Vista] = PESTANAS.find(([id]) => id === params.get('vista')) || PESTANAS[0]
  return (
    <div className="stack">
      <h2>Despensa y mercado</h2>
      <div className="pestanas pestanas-ajustes pestanas-naranja">
        {PESTANAS.map(([id, Icono, nombre]) => (
          <button key={id} className={pestana === id ? 'activo' : ''} aria-pressed={pestana === id} onClick={() => setParams({ vista: id }, { replace: true })}><Icono size={18} aria-hidden="true" />{nombre}</button>
        ))}
      </div>
      <Vista irA={(vista) => setParams({ vista }, { replace: true })} />
    </div>
  )
}
