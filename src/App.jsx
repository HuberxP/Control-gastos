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
const Jornada = lazy(() => import('./pages/Jornada'))
const Colilla = lazy(() => import('./pages/Colilla'))
const Horario = lazy(() => import('./pages/Horario'))

// [ruta, etiqueta, ícono, visible en la barra inferior del celular]
const NAV = [
  ['/', 'Inicio', '🏠', true],
  ['/movimientos', 'Movimientos', '📒', true],
  ['/deudas', 'Deudas', '🤝', true],
  ['/planificacion', 'Planificación', '🎯', true],
  ['/jornada', 'Jornada Laboral', '⏱️', false],
  ['/analisis', 'Análisis', '📊', false],
  ['/asesor', 'Asesor IA', '✨', false],
  ['/ajustes', 'Ajustes', '⚙️', false],
]

export default function App() {
  const [session, setSession] = useState(undefined)
  const { pathname } = useLocation()
  const { disponible, instalar } = useInstalar()
  const [plegado, setPlegado] = useState(() => {
    const g = localStorage.getItem('cg_nav_plegado')
    return g === null ? window.innerWidth < 1000 : g === '1'
  })
  const [mas, setMas] = useState(false)
  useEffect(() => setMas(false), [pathname])
  const alternarNav = () => setPlegado((p) => { localStorage.setItem('cg_nav_plegado', p ? '0' : '1'); return !p })

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  if (session === undefined) return <div className="centro">Cargando…</div>
  if (!session) return <Login />

  return (
    <div className={'app' + (plegado ? ' nav-plegado' : '')}>
      <header className="barra-superior">
        <div className="marca"><img src="/esx-logo.png" alt="ESX" className="marca-logo" /></div>
      </header>
      <nav className="nav">
        <div className="nav-cabecera">
          <button className="nav-toggle" onClick={alternarNav} aria-label="Menú" title={plegado ? 'Expandir Menú' : 'Contraer Menú'}>☰</button>
          <div className="marca"><img src="/esx-logo.png" alt="ESX" className="marca-logo" /></div>
        </div>
        {NAV.map(([to, label, icon, movil]) => (
          <NavLink key={to} to={to} end={to === '/'} className={'nav-link' + (movil ? '' : ' solo-escritorio-nav')} title={label}>
            <span className="nav-icon">{icon}</span>
            <span className="nav-label">{label}</span>
          </NavLink>
        ))}
        <button className={'nav-link nav-mas' + (NAV.some(([to, , , m]) => !m && pathname === to) ? ' active' : '')} onClick={() => setMas(!mas)}>
          <span className="nav-icon">☰</span><span className="nav-label">Más</span>
        </button>
        {disponible && <button className="btn-sec instalar-nav" onClick={instalar}>📲 Instalar App</button>}
        <button className="btn-link salir" title="Cerrar Sesión" onClick={() => supabase.auth.signOut()}><span className="salir-icono">🚪</span><span className="salir-texto">Cerrar Sesión</span></button>
      </nav>
      {mas && (
        <div className="modal-fondo" onClick={() => setMas(false)}>
          <div className="tarjeta modal menu-mas" onClick={(e) => e.stopPropagation()}>
            {NAV.filter(([, , , m]) => !m).map(([to, label, icon]) => (
              <NavLink key={to} to={to} className="menu-item"><span>{icon}</span>{label}</NavLink>
            ))}
            {disponible && <button className="menu-item" onClick={instalar}><span>📲</span>Instalar App</button>}
            <button className="menu-item neg" onClick={() => supabase.auth.signOut()}><span>🚪</span>Cerrar Sesión</button>
          </div>
        </div>
      )}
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
          <Route path="/jornada" element={<Jornada />} />
          <Route path="/jornada/colilla" element={<Colilla />} />
          <Route path="/jornada/horario" element={<Horario />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
        </Suspense>
      </main>
    </div>
  )
}
