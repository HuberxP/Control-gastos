import { useState } from 'react'
import { getCatalogos, guardarCuenta, guardarCategoria } from '../lib/data'
import { useAsync } from '../lib/useAsync'
import { money } from '../lib/format'
import { leerPerfil, guardarPerfil } from '../lib/perfil'
import { useInstalar } from '../lib/instalar'
import { supabase } from '../lib/supabase'

const SUGERIDAS = [
  { nombre: 'Nu', tipo: 'banco', color: '#820AD1' },
  { nombre: 'Nequi', tipo: 'billetera', color: '#DA0081' },
  { nombre: 'Bancolombia', tipo: 'banco', color: '#FDDA24' },
  { nombre: 'Efectivo', tipo: 'efectivo', color: '#22C55E' },
]

export default function Ajustes() {
  const cat = useAsync(getCatalogos)
  const [cuenta, setCuenta] = useState(null)
  const [categoria, setCategoria] = useState(null)
  const [perfil, setPerfil] = useState(leerPerfil)
  const [guardado, setGuardado] = useState(false)
  const [error, setError] = useState('')
  const app = useInstalar()

  if (cat.loading) return <p>Cargando…</p>
  if (cat.error) return <p className="error">{cat.error}</p>
  const { cuentas, categorias } = cat.data
  const faltan = SUGERIDAS.filter((s) => !cuentas.some((c) => c.nombre.toLowerCase() === s.nombre.toLowerCase()))

  const guardar = async (fn, obj, cerrar) => {
    setError('')
    try { await fn(obj); cerrar(null); cat.reload() } catch (e) { setError(e.message) }
  }

  return (
    <div className="stack">
      <h2>Ajustes</h2>
      {error && <p className="error">{error}</p>}

      <section className="tarjeta">
        <div className="fila-entre"><h3>Cuentas</h3><button className="btn-sec" onClick={() => setCuenta({ nombre: '', tipo: 'banco', saldo_inicial: 0, color: '#38bdf8', activa: true })}>+ Cuenta</button></div>
        <ul className="lista">
          {cuentas.map((c) => (
            <li key={c.id} className="clic" onClick={() => setCuenta(c)}><span className="punto" style={{ background: c.color }} />{c.nombre}<span className="tenue"> · {c.tipo}{!c.activa && ' · inactiva'}</span><b>{money(c.saldo)}</b></li>
          ))}
        </ul>
        {faltan.length > 0 && (
          <p className="tenue">Agregar rápido: {faltan.map((s) => <button key={s.nombre} className="chip clic" onClick={() => setCuenta({ ...s, saldo_inicial: 0, activa: true })}>+ {s.nombre}</button>)}</p>
        )}
        {cuenta && (
          <form className="sub-form" onSubmit={(e) => { e.preventDefault(); guardar(guardarCuenta, { ...cuenta, saldo_inicial: Number(cuenta.saldo_inicial) }, setCuenta) }}>
            <input placeholder="Nombre" value={cuenta.nombre} onChange={(e) => setCuenta({ ...cuenta, nombre: e.target.value })} required />
            <select value={cuenta.tipo} onChange={(e) => setCuenta({ ...cuenta, tipo: e.target.value })}>
              {['banco', 'billetera', 'efectivo', 'ahorro', 'otro'].map((t) => <option key={t}>{t}</option>)}
            </select>
            <label>Saldo inicial<input type="number" value={cuenta.saldo_inicial} onChange={(e) => setCuenta({ ...cuenta, saldo_inicial: e.target.value })} /></label>
            <input type="color" value={cuenta.color} onChange={(e) => setCuenta({ ...cuenta, color: e.target.value })} />
            <label className="check"><input type="checkbox" checked={cuenta.activa} onChange={(e) => setCuenta({ ...cuenta, activa: e.target.checked })} /> Activa</label>
            <button className="btn">Guardar</button><button type="button" className="btn-sec" onClick={() => setCuenta(null)}>Cancelar</button>
          </form>
        )}
      </section>

      <section className="tarjeta">
        <div className="fila-entre"><h3>Categorías</h3><button className="btn-sec" onClick={() => setCategoria({ nombre: '', tipo: 'egreso', tope_mensual: '', icono: '', activa: true })}>+ Categoría</button></div>
        <ul className="lista">
          {categorias.map((c) => (
            <li key={c.id} className="clic" onClick={() => setCategoria({ ...c, tope_mensual: c.tope_mensual ?? '' })}>{c.icono} {c.nombre}<span className="tenue"> · {c.tipo}</span><b>{c.tope_mensual ? `tope ${money(c.tope_mensual)}` : ''}</b></li>
          ))}
        </ul>
        {categoria && (
          <form className="sub-form" onSubmit={(e) => { e.preventDefault(); guardar(guardarCategoria, { ...categoria, tope_mensual: categoria.tope_mensual ? Number(categoria.tope_mensual) : null }, setCategoria) }}>
            <input placeholder="Icono (emoji)" value={categoria.icono || ''} onChange={(e) => setCategoria({ ...categoria, icono: e.target.value })} style={{ width: 90 }} />
            <input placeholder="Nombre" value={categoria.nombre} onChange={(e) => setCategoria({ ...categoria, nombre: e.target.value })} required />
            <select value={categoria.tipo} onChange={(e) => setCategoria({ ...categoria, tipo: e.target.value })}><option value="egreso">egreso</option><option value="ingreso">ingreso</option></select>
            <label>Tope mensual<input type="number" min="1" value={categoria.tope_mensual} onChange={(e) => setCategoria({ ...categoria, tope_mensual: e.target.value })} placeholder="opcional" /></label>
            <label className="check"><input type="checkbox" checked={categoria.activa} onChange={(e) => setCategoria({ ...categoria, activa: e.target.checked })} /> Activa</label>
            <button className="btn">Guardar</button><button type="button" className="btn-sec" onClick={() => setCategoria(null)}>Cancelar</button>
          </form>
        )}
      </section>

      <CambiarClave />

      <section className="tarjeta">
        <h3>📲 Instalar en el celular</h3>
        {app.instalada ? <p className="pos">Ya la estás usando como app instalada ✓</p>
          : app.disponible ? <button className="btn" onClick={app.instalar}>Instalar app</button>
          : app.ios ? <p className="tenue">En iPhone: abre esta página en Safari, toca Compartir ⬆️ y luego "Agregar a inicio".</p>
          : <p className="tenue">En Android: abre el menú ⋮ de Chrome y toca "Instalar app" o "Agregar a pantalla principal".</p>}
      </section>

      <section className="tarjeta">
        <h3>Tu perfil para el asesor IA</h3>
        <p className="tenue">Esto se envía a DeepSeek solo cuando pides un análisis y lo apruebas. Se guarda únicamente en este navegador.</p>
        <label>Sobre mí<textarea rows={3} value={perfil.sobre_mi} onChange={(e) => setPerfil({ ...perfil, sobre_mi: e.target.value })} placeholder="Ej. Estudiante universitario en Colombia, ingreso por nómina…" /></label>
        <label>Metas<textarea rows={3} value={perfil.metas} onChange={(e) => setPerfil({ ...perfil, metas: e.target.value })} placeholder="Ej. Ahorrar 2 millones para marzo, bajar el gasto hormiga…" /></label>
        <label>Tono de los consejos<input value={perfil.tono} onChange={(e) => setPerfil({ ...perfil, tono: e.target.value })} /></label>
        <div className="fila"><button className="btn" onClick={() => { guardarPerfil(perfil); setGuardado(true); setTimeout(() => setGuardado(false), 2000) }}>Guardar perfil</button>{guardado && <span className="pos">Guardado ✓</span>}</div>
      </section>
    </div>
  )
}

// Cambiar contraseña de la cuenta (Supabase Auth). Útil si entraste con enlace mágico.
function CambiarClave() {
  const [clave, setClave] = useState('')
  const [clave2, setClave2] = useState('')
  const [msg, setMsg] = useState(null)
  const guardar = async (e) => {
    e.preventDefault()
    if (clave !== clave2) return setMsg({ error: 'Las contraseñas no coinciden.' })
    const { error } = await supabase.auth.updateUser({ password: clave })
    setMsg(error ? { error: error.message } : { ok: 'Contraseña actualizada ✓' })
    if (!error) { setClave(''); setClave2('') }
  }
  return (
    <section className="tarjeta">
      <h3>🔑 Cambiar contraseña</h3>
      <form className="sub-form" onSubmit={guardar} style={{ borderTop: 0, marginTop: 0, paddingTop: 0 }}>
        <input type="password" placeholder="Nueva contraseña (mín. 8)" minLength={8} value={clave} onChange={(e) => setClave(e.target.value)} required autoComplete="new-password" />
        <input type="password" placeholder="Repítela" minLength={8} value={clave2} onChange={(e) => setClave2(e.target.value)} required autoComplete="new-password" />
        <button className="btn">Guardar</button>
      </form>
      {msg?.error && <p className="error">{msg.error}</p>}
      {msg?.ok && <p className="pos">{msg.ok}</p>}
    </section>
  )
}
