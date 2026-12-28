import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { BotonGuardar } from '../lib/guardar'

// Login con email + contraseña de Supabase Auth.
// Solo el email configurado como propietario (config_privada) puede ver datos:
// cualquier otro usuario entra pero las políticas RLS le devuelven vacío.
export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [modo, setModo] = useState('password')
  const [msg, setMsg] = useState('')
  const [cargando, setCargando] = useState(false)

  const entrar = async (e) => {
    e.preventDefault()
    setCargando(true)
    setMsg('')
    const { error } =
      modo === 'password'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin, shouldCreateUser: false } })
    setCargando(false)
    if (error) setMsg(error.message)
    else if (modo === 'link') setMsg('Enviamos un enlace de acceso a su correo. Ábralo en este dispositivo.')
  }

  return (
    <div className="centro">
      <form className="tarjeta login" onSubmit={entrar}>
        <h1><img src="/esx-logo.png" alt="ESX" className="login-logo" /></h1>
        <label>Correo electrónico<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        {modo === 'password' && (
          <label>Contraseña<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        )}
        <BotonGuardar ocupado={cargando}>{cargando ? 'Ingresando…' : modo === 'password' ? 'Iniciar sesión' : 'Enviar enlace'}</BotonGuardar>
        <button type="button" className="btn-link" onClick={() => setModo(modo === 'password' ? 'link' : 'password')}>
          {modo === 'password' ? 'Ingresar con enlace por correo' : 'Ingresar con contraseña'}
        </button>
        {msg && <p className="aviso">{msg}</p>}
      </form>
    </div>
  )
}
