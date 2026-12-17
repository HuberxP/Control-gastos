import { lazy, Suspense, useEffect, useState } from 'react'
import { NavLink, Route, Routes, Navigate } from 'react-router-dom'
import { supabase } from './lib/supabase'
import Login from './pages/Login'
const Resumen = lazy(() => import('./pages/Resumen'))
const Movimientos = lazy(() => import('./pages/Movimientos'))
const Analisis = lazy(() => import('./pages/Analisis'))
const Deudas = lazy(() => import('./pages/Deudas'))
const Asesor = lazy(() => import('./pages/Asesor'))
const Ajustes = lazy(() => import('./pages/Ajustes'))

const NAV = [
  ['/', 'Resumen', '🏠'],
  ['/movimientos', 'Movimientos', '📒'],
  ['/analisis', 'Análisis', '📊'],
  ['/deudas', 'Deudas', '🤝'],
  ['/asesor', 'Asesor IA', '✨'],
  ['/ajustes', 'Ajustes', '⚙️'],
]

export default function App() {
  const [session, setSession] = useState(undefined)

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
        <div className="marca">💸 Gastos</div>
        {NAV.map(([to, label, icon]) => (
          <NavLink key={to} to={to} end={to === '/'} className="nav-link">
            <span className="nav-icon">{icon}</span>
            <span className="nav-label">{label}</span>
          </NavLink>
        ))}
        <button className="btn-link salir" onClick={() => supabase.auth.signOut()}>Salir</button>
      </nav>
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
