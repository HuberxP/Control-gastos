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
const Planificacion = lazy(() => import('./pages/Planificacion'))

// [ruta, etiqueta, ícono]
const NAV = [
  ['/', 'Inicio', '🏠'],
  ['/movimientos', 'Movimientos', '📒'],
  ['/deudas', 'Deudas', '🤝'],
  ['/planificacion', 'Planificación', '🎯'],
  ['/analisis', 'Análisis', '📊'],
  ['/asesor', 'Asesor IA', '✨'],
  ['/ajustes', 'Ajustes', '⚙️'],
]

export default function App() {
  const [session, setSession] = useState(undefined)
  const { pathname } = useLocation()
  const { disponible, instalar } = useInstalar()
  const [plegado, setPlegado] = useState(() => {
    const g = localStorage.getItem('cg_nav_plegado')
    return g === null ? window.innerWidth < 1000 : g === '1'
  })
  const [abierto, setAbierto] = useState(false)
  useEffect(() => setAbierto(false), [pathname])
  const esMovil = () => window.matchMedia('(max-width:760px)').matches
  const alternarNav = () => esMovil() ? setAbierto((a) => !a) : setPlegado((p) => { localStorage.setItem('cg_nav_plegado', p ? '0' : '1'); return !p })

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  if (session === undefined) return <div className="centro">Cargando…</div>
  if (!session) return <Login />

  return (
    <div className={'app' + (plegado ? ' nav-plegado' : '') + (abierto ? ' menu-abierto' : '')}>
      <header className="barra-superior">
        <button className="nav-toggle" onClick={() => setAbierto(true)} aria-label="Abrir Menú">☰</button>
        <div className="marca">💸 Control de Gastos</div>
      </header>
      <div className="nav-fondo" onClick={() => setAbierto(false)} />
      <nav className="nav">
        <div className="nav-cabecera">
          <button className="nav-toggle" onClick={alternarNav} aria-label="Menú" title={plegado ? 'Expandir Menú' : 'Contraer Menú'}>☰</button>
          <div className="marca">💸 Control de Gastos</div>
        </div>
        {NAV.map(([to, label, icon]) => (
          <NavLink key={to} to={to} end={to === '/'} className="nav-link" title={label}>
            <span className="nav-icon">{icon}</span>
            <span className="nav-label">{label}</span>
          </NavLink>
        ))}
        {disponible && <button className="btn-sec instalar-nav" onClick={instalar}>📲 Instalar App</button>}
        <button className="btn-link salir" title="Cerrar Sesión" onClick={() => supabase.auth.signOut()}><span className="salir-icono">🚪</span><span className="salir-texto">Cerrar Sesión</span></button>
      </nav>
      {['/', '/movimientos', '/deudas'].includes(pathname) && (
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
          <Route path="/planificacion" element={<Planificacion />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
        </Suspense>
      </main>
    </div>
  )
}
