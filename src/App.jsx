import { Suspense, useEffect, useState } from 'react'
import { NavLink, Route, Routes, Navigate, Link, useLocation } from 'react-router-dom'
import { useInstalar } from './lib/instalar'
import { cargarPagina, LimiteError } from './lib/cargarPagina'
import { supabase } from './lib/supabase'
import { olvidarDatos } from './lib/useAsync'
import { useActividad } from './lib/actividad'
import { Avisos } from './lib/avisos'
import Cargando from './lib/Cargando'
import { CalendarDays, ChartColumn, Clock, Download, Handshake, House, LogOut, Menu, Plus, ReceiptText, Settings, ShoppingBasket, Sparkles, Target, X } from 'lucide-react'
import Login from './pages/Login'
const Resumen = cargarPagina(() => import('./pages/Resumen'))
const Movimientos = cargarPagina(() => import('./pages/Movimientos'))
const Analisis = cargarPagina(() => import('./pages/Analisis'))
const Deudas = cargarPagina(() => import('./pages/Deudas'))
const Asesor = cargarPagina(() => import('./pages/Asesor'))
const Ajustes = cargarPagina(() => import('./pages/Ajustes'))
const Planificacion = cargarPagina(() => import('./pages/Planificacion'))
const Jornada = cargarPagina(() => import('./pages/Jornada'))
const Colilla = cargarPagina(() => import('./pages/Colilla'))
const ConfigNomina = cargarPagina(() => import('./pages/ConfigNomina'))
const Horario = cargarPagina(() => import('./pages/Horario'))
const Mercado = cargarPagina(() => import('./pages/Mercado'))
const PAGINAS = [Resumen, Movimientos, Deudas, Planificacion, Jornada, Horario, Mercado, Analisis, Asesor, Ajustes, Colilla, ConfigNomina]

// Menú por grupos: [título, [ruta, etiqueta, ícono][]]
const NAV = [
  ['Finanzas', [
    ['/', 'Inicio', House],
    ['/movimientos', 'Movimientos', ReceiptText],
    ['/deudas', 'Deudas', Handshake],
    ['/planificacion', 'Planificación', Target],
    ['/analisis', 'Análisis', ChartColumn],
    ['/asesor', 'Asesor IA', Sparkles],
  ]],
  ['Trabajo', [
    ['/jornada', 'Jornada laboral', Clock],
    ['/horario', 'Mi horario', CalendarDays],
  ]],
  ['Hogar', [['/mercado', 'Despensa y mercado', ShoppingBasket]]],
  ['General', [['/ajustes', 'Ajustes', Settings]]],
]

export default function App() {
  const [session, setSession] = useState(undefined)
  const { pathname } = useLocation()
  const { disponible, instalar } = useInstalar()
  const [plegado, setPlegado] = useState(() => {
    const g = localStorage.getItem('cg_nav_plegado')
    return g === null ? window.innerWidth < 1000 : g === '1'
  })
  // En el celular el menú es un panel que se abre desde la izquierda.
  const [abierto, setAbierto] = useState(false)
  useEffect(() => setAbierto(false), [pathname])
  useEffect(() => {
    if (!abierto) return
    const tecla = (e) => e.key === 'Escape' && setAbierto(false)
    document.addEventListener('keydown', tecla)
    document.body.classList.add('sin-scroll')
    return () => { document.removeEventListener('keydown', tecla); document.body.classList.remove('sin-scroll') }
  }, [abierto])
  const alternarNav = () => setPlegado((p) => { localStorage.setItem('cg_nav_plegado', p ? '0' : '1'); return !p })

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((e, s) => { if (e === 'SIGNED_OUT') olvidarDatos(); setSession(s) })
    return () => sub.subscription.unsubscribe()
  }, [])

  // Con la app ya abierta se descargan las demás secciones, para que cambiar entre ellas sea inmediato.
  const conSesion = !!session
  useEffect(() => {
    if (!conSesion) return
    const t = setTimeout(() => PAGINAS.forEach((p) => p.precargar()), 1500)
    return () => clearTimeout(t)
  }, [conSesion])
  useEffect(() => { window.scrollTo(0, 0) }, [pathname]) // con llaves: en Chrome reciente scrollTo devuelve una promesa y React la tomaría como limpieza
  const actividad = useActividad()

  if (session === undefined) return <div className="centro">Cargando…</div>
  if (!session) return <Login />

  return (
    <div className={'app' + (plegado ? ' nav-plegado' : '')}>
      <div className={'actividad' + (actividad ? ' activa' : '')} aria-hidden="true" />
      <Avisos />
      <header className="barra-superior">
        <button className="nav-toggle solo-movil" onClick={() => setAbierto(true)} aria-label="Abrir menú" aria-expanded={abierto} aria-controls="menu"><Menu size={22} aria-hidden="true" /></button>
        <button className="nav-toggle solo-escritorio" onClick={alternarNav} aria-label={plegado ? 'Expandir menú' : 'Contraer menú'} title={plegado ? 'Expandir menú' : 'Contraer menú'} aria-expanded={!plegado} aria-controls="menu"><Menu size={22} aria-hidden="true" /></button>
        <div className="marca"><img src="/esx-logo.png" alt="ESX" className="marca-logo" /></div>
      </header>
      {abierto && <div className="nav-fondo" onClick={() => setAbierto(false)} />}
      <div className="cuerpo">
      <nav id="menu" className={'nav' + (abierto ? ' abierto' : '')} aria-label="Menú principal">
        <div className="nav-cabecera solo-movil">
          <b>Menú</b>
          <button className="nav-toggle nav-cerrar" onClick={() => setAbierto(false)} aria-label="Cerrar menú"><X size={20} aria-hidden="true" /></button>
        </div>
        {NAV.map(([grupo, enlaces]) => (
          <div key={grupo} className="nav-grupo">
            <span className="nav-titulo">{grupo}</span>
            {enlaces.map(([to, label, Icono]) => (
              <NavLink key={to} to={to} end={to === '/'} className="nav-link" title={label} onClick={() => setAbierto(false)}>
                <Icono size={20} aria-hidden="true" />
                <span className="nav-label">{label}</span>
              </NavLink>
            ))}
          </div>
        ))}
        <div className="nav-pie">
          {disponible && <button className="nav-link" title="Instalar app" onClick={instalar}><Download size={20} aria-hidden="true" /><span className="nav-label">Instalar app</span></button>}
          <button className="nav-link salir" title="Cerrar sesión" onClick={() => supabase.auth.signOut()}><LogOut size={20} aria-hidden="true" /><span className="nav-label">Cerrar sesión</span></button>
        </div>
      </nav>
      {['/', '/movimientos', '/deudas'].includes(pathname) && (
        <Link to="/movimientos?nuevo=1" className="fab" aria-label="Nuevo movimiento"><Plus size={28} aria-hidden="true" /></Link>
      )}
      <main className="contenido">
        <LimiteError ruta={pathname}>
        <Suspense fallback={<Cargando cifras={4} />}>
        <div key={pathname} className="pagina-entra">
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
          <Route path="/jornada/configuracion" element={<ConfigNomina />} />
          <Route path="/horario" element={<Horario />} />
          <Route path="/jornada/horario" element={<Navigate to="/horario" replace />} />
          <Route path="/mercado" element={<Mercado />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
        </div>
        </Suspense>
        </LimiteError>
      </main>
      </div>
    </div>
  )
}
