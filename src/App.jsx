import { lazy, Suspense, useEffect, useState } from 'react'
import { NavLink, Route, Routes, Navigate, Link, useLocation } from 'react-router-dom'
import { useInstalar } from './lib/instalar'
import { supabase } from './lib/supabase'
import Login from './pages/Login'
const Resumen = lazy(() => import('./pages/Resumen'))
const Movimientos = lazy(() => import('./pages/Movimientos'))
const Analisis = lazy(() => import('./pages/Analisis'))
const Deudas = lazy(() => import('./pages/Deudas'))
const Asesor = lazy(() => import('./pages/Asesor'))
const Ajustes = lazy(() => import('./pages/Ajustes'))

const NAV = [
  ['/', 'Inicio', '🏠'],
  ['/movimientos', 'Movimientos', '📒'],
  ['/analisis', 'Análisis', '📊'],
  ['/deudas', 'Deudas', '🤝'],
  ['/asesor', 'Asesor IA', '✨'],
  ['/ajustes', 'Ajustes', '⚙️'],
]

export default function App() {
  const [session, setSession] = useState(undefined)
  const { pathname } = useLocation()
  const { disponible, instalar } = useInstalar()

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  if (session === undefined) return <div className="centro">Cargando…</div>
  if (!session) return <Login />

  return (
    <div className="app">
      <nav className="nav">
        <div className="marca">💸 Control de Gastos</div>
        {NAV.map(([to, label, icon]) => (
          <NavLink key={to} to={to} end={to === '/'} className="nav-link">
            <span className="nav-icon">{icon}</span>
            <span className="nav-label">{label}</span>
          </NavLink>
        ))}
        {disponible && <button className="btn-sec instalar-nav" onClick={instalar}>📲 Instalar App</button>}
        <button className="btn-link salir" onClick={() => supabase.auth.signOut()}>Cerrar Sesión</button>
      </nav>
      {pathname !== '/asesor' && pathname !== '/ajustes' && (
        <Link to="/movimientos?nuevo=1" className="fab" aria-label="Nuevo movimiento">+</Link>
      )}
      <main className="contenido">
        <Suspense fallback={<p>Cargando…</p>}>
        <Routes>
          <Route path="/" element={<Resumen />} />
          <Route path="/movimientos" element={<Movimientos />} />
          <Route path="/analisis" element={<Analisis />} />
          <Route path="/deudas" element={<Deudas />} />
          <Route path="/asesor" element={<Asesor />} />
          <Route path="/ajustes" element={<Ajustes />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
        </Suspense>
      </main>
    </div>
  )
}
