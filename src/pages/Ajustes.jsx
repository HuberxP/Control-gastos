import { useState } from 'react'
import { getCatalogos, guardarCuenta, guardarCategoria, getTonoIA, guardarTonoIA, tienePinAlexa, guardarPinAlexa } from '../lib/data'
import { useAsync } from '../lib/useAsync'
import Cargando from '../lib/Cargando'
import { useGuardar, BotonGuardar } from '../lib/guardar'
import { money } from '../lib/format'
import { TIPO_CUENTA } from '../lib/etiquetas'
import { leerPerfil, guardarPerfil } from '../lib/perfil'
import { useInstalar } from '../lib/instalar'
import { supabase } from '../lib/supabase'
import { BANCOS, BancoLogo, bancoPorId } from '../lib/bancos'
import InputMonto from '../lib/InputMonto'
import { KeyRound, Landmark, Mic, Plus, Settings, Smartphone, Sparkles, Tags } from 'lucide-react'

const SECCIONES = [
  ['cuentas', Landmark, 'Cuentas'],
  ['categorias', Tags, 'Categorías'],
  ['perfil', Sparkles, 'Perfil IA'],
  ['app', Settings, 'Aplicación'],
]
const ICONOS = ['🍽️', '🏠', '🌐', '🛋️', '🎮', '🎬', '👕', '🧼', '🐜', '👪', '👨‍👩‍👧', '🎓', '🤖', '🚌', '⛽', '💊', '🐶', '🎁', '📱', '💡', '💧', '🛒', '☕', '🍺', '✈️', '💼', '💰', '📈', '🏷️']

export default function Ajustes() {
  const [seccion, setSeccion] = useState(() => new URLSearchParams(location.search).get('seccion') || 'cuentas')
  const cat = useAsync(getCatalogos, [], 'catalogos')

  return (
    <div className="stack">
      <h2>Ajustes</h2>
      <div className="pestanas pestanas-ajustes">
        {SECCIONES.map(([id, Icono, nombre]) => (
          <button key={id} className={seccion === id ? 'activo' : ''} onClick={() => setSeccion(id)}><Icono size={18} aria-hidden="true" />{nombre}</button>
        ))}
      </div>
      {cat.error && <p className="error">{cat.error}</p>}
      {cat.loading ? <Cargando /> : cat.data && <>
        {seccion === 'cuentas' && <Cuentas cuentas={cat.data.cuentas} recargar={cat.reload} />}
        {seccion === 'categorias' && <Categorias categorias={cat.data.categorias} recargar={cat.reload} />}
      </>}
      {seccion === 'perfil' && <><Tono /><Perfil /></>}
      {seccion === 'app' && <><PinAlexa /><Instalar /><CambiarClave /></>}
    </div>
  )
}

// ---------------- Cuentas ----------------
function Cuentas({ cuentas, recargar }) {
  const [editando, setEditando] = useState(null)
  const total = cuentas.filter((c) => c.activa).reduce((s, c) => s + Number(c.saldo), 0)
  return (
    <>
      <div className="fila-entre">
        <p className="tenue">Saldo total en cuentas activas: <b className="txt">{money(total)}</b></p>
        <button className="btn" onClick={() => setEditando({ nombre: '', banco: '', tipo: 'banco', saldo_inicial: 0, color: '#38bdf8', activa: true })}><Plus size={18} aria-hidden="true" /> Nueva Cuenta</button>
      </div>
      <div className="grid-tarjetas">
        {cuentas.map((c) => (
          <button key={c.id} className={'tarjeta cuenta-card' + (c.activa ? '' : ' inactiva')} onClick={() => setEditando(c)}>
            <BancoLogo banco={c.banco} color={c.color} nombre={c.nombre} size={44} />
            <div className="cuenta-info">
              <b>{c.nombre}</b>
              <small className="tenue">{TIPO_CUENTA[c.tipo] || c.tipo}{!c.activa && ' · Inactiva'}</small>
            </div>
            <strong className={Number(c.saldo) < 0 ? 'neg' : ''}>{money(c.saldo)}</strong>
          </button>
        ))}
      </div>
      {editando && <FormCuenta inicial={editando} onClose={() => setEditando(null)} onSaved={() => { setEditando(null); recargar() }} />}
    </>
  )
}

function FormCuenta({ inicial, onClose, onSaved }) {
  const [c, setC] = useState(inicial)
  const { ocupado, error, guardar: enviar } = useGuardar()
  const elegirBanco = (b) => setC({ ...c, banco: b.id, tipo: b.tipo, color: b.fondo, nombre: c.nombre && c.nombre !== bancoPorId(c.banco)?.nombre ? c.nombre : b.nombre })
  const guardar = (e) => {
    e.preventDefault()
    enviar(async () => { await guardarCuenta({ ...c, saldo_inicial: Number(c.saldo_inicial || 0), banco: c.banco || null }); onSaved() }, 'Cuenta Guardada')
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>{c.id ? 'Editar Cuenta' : 'Nueva Cuenta'}</h3>
        <div className="campo">
          <span className="campo-titulo">Banco o Billetera</span>
          <div className="bancos-grid">
            {BANCOS.map((b) => (
              <button type="button" key={b.id} className={'banco-opcion' + (c.banco === b.id ? ' activo' : '')} onClick={() => elegirBanco(b)}>
                <BancoLogo banco={b.id} size={40} /><small>{b.nombre}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="grid-2">
          <label>Nombre de la Cuenta<input value={c.nombre} onChange={(e) => setC({ ...c, nombre: e.target.value })} required placeholder="Ej.: Nu Ahorros" /></label>
          <label>Tipo
            <select value={c.tipo} onChange={(e) => setC({ ...c, tipo: e.target.value })}>
              {Object.entries(TIPO_CUENTA).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label>Saldo Inicial (COP)<InputMonto permitirNegativo value={c.saldo_inicial} onChange={(e) => setC({ ...c, saldo_inicial: e.target.value })} /></label>
          <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={c.activa} onChange={(e) => setC({ ...c, activa: e.target.checked })} /> Cuenta Activa</label>
        </div>
        <small className="tenue">El saldo inicial es lo que tenía la cuenta antes de empezar a registrar movimientos.</small>
        {error && <p className="error">{error}</p>}
        <div className="fila-fin"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><BotonGuardar ocupado={ocupado}>Guardar</BotonGuardar></div>
      </form>
    </div>
  )
}

// ---------------- Categorías ----------------
function Categorias({ categorias, recargar }) {
  const [editando, setEditando] = useState(null)
  const grupo = (tipo) => categorias.filter((c) => c.tipo === tipo)
  const lista = (tipo, titulo) => (
    <section className="tarjeta">
      <div className="fila-entre">
        <h3>{titulo} <span className={'etiqueta-tipo ' + tipo}>{tipo === 'egreso' ? 'Egreso' : 'Ingreso'}</span></h3>
        <button className="btn-sec" onClick={() => setEditando({ nombre: '', tipo, tope_mensual: '', icono: tipo === 'egreso' ? '🏷️' : '💰', activa: true })}><Plus size={16} aria-hidden="true" /> Agregar</button>
      </div>
      <div className="grid-cat">
        {grupo(tipo).map((c) => (
          <button key={c.id} className={'cat-card ' + tipo} onClick={() => setEditando({ ...c, tope_mensual: c.tope_mensual ?? '' })}>
            <span className="cat-icono">{c.icono || '🏷️'}</span>
            <span className="cat-nombre">{c.nombre}</span>
            {c.tope_mensual && <small className="tenue">Tope: {money(c.tope_mensual)}</small>}
          </button>
        ))}
      </div>
    </section>
  )
  return (
    <>
      {lista('egreso', 'Categorías de Gastos')}
      {lista('ingreso', 'Categorías de Ingresos')}
      {editando && <FormCategoria inicial={editando} onClose={() => setEditando(null)} onSaved={() => { setEditando(null); recargar() }} />}
    </>
  )
}

function FormCategoria({ inicial, onClose, onSaved }) {
  const [c, setC] = useState(inicial)
  const { ocupado, error, guardar: enviar } = useGuardar()
  const guardar = (e) => {
    e.preventDefault()
    enviar(async () => { await guardarCategoria({ ...c, tope_mensual: c.tope_mensual ? Number(c.tope_mensual) : null }); onSaved() }, 'Categoría Guardada')
  }
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>{c.id ? 'Editar Categoría' : 'Nueva Categoría'}</h3>
        <div className="segmentado">
          <button type="button" className={c.tipo === 'egreso' ? 'activo txt-egreso' : ''} onClick={() => setC({ ...c, tipo: 'egreso' })}>Egreso</button>
          <button type="button" className={c.tipo === 'ingreso' ? 'activo txt-ingreso' : ''} onClick={() => setC({ ...c, tipo: 'ingreso' })}>Ingreso</button>
        </div>
        <label>Nombre<input value={c.nombre} onChange={(e) => setC({ ...c, nombre: e.target.value })} required /></label>
        <div className="campo">
          <span className="campo-titulo">Ícono</span>
          <div className="iconos-grid">
            {ICONOS.map((i) => <button type="button" key={i} className={c.icono === i ? 'activo' : ''} onClick={() => setC({ ...c, icono: i })}>{i}</button>)}
          </div>
        </div>
        {c.tipo === 'egreso' && (
          <label>Tope Mensual (Opcional)<InputMonto min={1} value={c.tope_mensual} onChange={(e) => setC({ ...c, tope_mensual: e.target.value })} placeholder="Ej.: 300.000" />
            <small className="tenue">Recibirá un aviso cuando un gasto haga superar este límite en el mes.</small></label>
        )}
        <label className="check"><input type="checkbox" checked={c.activa} onChange={(e) => setC({ ...c, activa: e.target.checked })} /> Categoría Activa</label>
        {error && <p className="error">{error}</p>}
        <div className="fila-fin"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><BotonGuardar ocupado={ocupado}>Guardar</BotonGuardar></div>
      </form>
    </div>
  )
}

// ---------------- Perfil IA ----------------
const TONOS = [
  ['formal', 'Formal', 'Su saldo va bien. Le recomiendo reducir los gastos en restaurantes.'],
  ['cercano', 'Cercano', 'Quiubo, vas bien de plata. Pero ojo con los restaurantes, por ahí se te está yendo. Deja la sinvergüencería con los domicilios.'],
]

function Tono() {
  const actual = useAsync(getTonoIA)
  const [elegido, setElegido] = useState(null)
  const [estado, setEstado] = useState('')
  const [error, setError] = useState('')
  const tono = elegido ?? actual.data
  const cambiar = async (nuevo) => {
    if (nuevo === tono) return
    setElegido(nuevo); setEstado('guardando'); setError('')
    try { await guardarTonoIA(nuevo); setEstado('guardado') } catch (e) { setElegido(tono); setEstado(''); setError(e.message) }
  }
  return (
    <section className="tarjeta stack">
      <div>
        <h3>Tono de la IA</h3>
        <p className="tenue">Cómo le hablan el Asesor IA, el análisis de la colilla y Alexa. En tono cercano, el análisis termina con un regaño que incluye insultos moderados. Se guarda en su cuenta y aplica en todos sus dispositivos.</p>
      </div>
      {actual.loading ? <p className="tenue">Cargando…</p> : (
        <div className="segmentado" role="group" aria-label="Tono de la IA">
          {TONOS.map(([id, nombre]) => (
            <button key={id} type="button" className={tono === id ? 'activo' : ''} aria-pressed={tono === id} disabled={!tono || estado === 'guardando'} onClick={() => cambiar(id)}>{nombre}</button>
          ))}
        </div>
      )}
      {tono && <p className="tenue">Ejemplo: «{TONOS.find(([id]) => id === tono)[2]}»</p>}
      {estado === 'guardado' && <span className="pos">Guardado ✓</span>}
      {(error || actual.error) && <p className="error">{error || actual.error}</p>}
    </section>
  )
}

function Perfil() {
  const [perfil, setPerfil] = useState(leerPerfil)
  const [guardado, setGuardado] = useState(false)
  return (
    <section className="tarjeta stack">
      <div>
        <h3>Perfil para el Asesor IA</h3>
        <p className="tenue">Esta información solo se envía a DeepSeek cuando solicita un análisis y lo autoriza. Se almacena únicamente en este navegador.</p>
      </div>
      <label>Sobre Mí<textarea rows={3} value={perfil.sobre_mi} onChange={(e) => setPerfil({ ...perfil, sobre_mi: e.target.value })} placeholder="Ej.: Estudiante universitario en Colombia, ingreso por nómina…" /></label>
      <label>Metas Financieras<textarea rows={3} value={perfil.metas} onChange={(e) => setPerfil({ ...perfil, metas: e.target.value })} placeholder="Ej.: Ahorrar $2.000.000 para marzo, reducir el gasto hormiga…" /></label>
      <div className="fila"><button className="btn" onClick={() => { guardarPerfil(perfil); setGuardado(true); setTimeout(() => setGuardado(false), 2000) }}>Guardar Perfil</button>{guardado && <span className="pos">Guardado ✓</span>}</div>
    </section>
  )
}

// ---------------- Aplicación ----------------
function Instalar() {
  const app = useInstalar()
  return (
    <section className="tarjeta">
      <h3 className="icono-texto"><Smartphone size={18} aria-hidden="true" /> Instalar en el Celular</h3>
      {app.instalada ? <p className="pos">La aplicación ya está instalada en este dispositivo ✓</p>
        : app.disponible ? <button className="btn" onClick={app.instalar}>Instalar Aplicación</button>
        : app.ios ? <p className="tenue">En iPhone: abra esta página en Safari, toque Compartir ⬆️ y luego "Agregar a Inicio".</p>
        : <p className="tenue">En Android: abra el menú ⋮ de Chrome y toque "Instalar Aplicación" o "Agregar a Pantalla Principal".</p>}
    </section>
  )
}

function PinAlexa() {
  const activo = useAsync(tienePinAlexa)
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [msg, setMsg] = useState(null)
  const [ocupado, setOcupado] = useState(false)
  const aplicar = async (valor, ok) => {
    setOcupado(true); setMsg(null)
    try { await guardarPinAlexa(valor); setPin(''); setPin2(''); setMsg({ ok }); activo.reload() } catch (e) { setMsg({ error: e.message }) }
    setOcupado(false)
  }
  const guardar = (e) => {
    e.preventDefault()
    if (pin !== pin2) return setMsg({ error: 'Los PIN no coinciden.' })
    aplicar(pin, 'PIN guardado ✓')
  }
  const campo = (valor, cambiar, texto) => (
    <input type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} title="4 dígitos" placeholder={texto} aria-label={texto} value={valor} onChange={(e) => cambiar(e.target.value.replace(/\D/g, ''))} required autoComplete="off" />
  )
  return (
    <section className="tarjeta">
      <h3 className="icono-texto"><Mic size={18} aria-hidden="true" /> PIN de Alexa</h3>
      <p className="tenue">Alexa lo pide una vez por conversación antes de decir cifras de dinero o registrar movimientos. El horario de trabajo se consulta sin PIN. Tres intentos fallidos lo bloquean 15 minutos.</p>
      {!activo.loading && !activo.error && <p>{activo.data ? <span className="pos">PIN activo ✓</span> : 'Sin PIN: cualquiera que use su Echo puede consultar.'}</p>}
      <form className="sub-form" onSubmit={guardar} style={{ borderTop: 0, marginTop: 0, paddingTop: 0 }}>
        {campo(pin, setPin, activo.data ? 'Nuevo PIN de 4 dígitos' : 'PIN de 4 dígitos')}
        {campo(pin2, setPin2, 'Confirmar PIN')}
        <BotonGuardar ocupado={ocupado}>Guardar PIN</BotonGuardar>
        {activo.data && <button type="button" className="btn-sec" disabled={ocupado} onClick={() => aplicar(null, 'PIN eliminado. Alexa ya no lo pedirá.')}>Quitar PIN</button>}
      </form>
      <small className="tenue">Se dice en voz alta, así que no use el mismo PIN de su banco.</small>
      {(msg?.error || activo.error) && <p className="error">{msg?.error || activo.error}</p>}
      {msg?.ok && <p className="pos">{msg.ok}</p>}
    </section>
  )
}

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
      <h3 className="icono-texto"><KeyRound size={18} aria-hidden="true" /> Cambiar Contraseña</h3>
      <form className="sub-form" onSubmit={guardar} style={{ borderTop: 0, marginTop: 0, paddingTop: 0 }}>
        <input type="password" placeholder="Nueva contraseña (mínimo 8 caracteres)" minLength={8} value={clave} onChange={(e) => setClave(e.target.value)} required autoComplete="new-password" />
        <input type="password" placeholder="Confirmar contraseña" minLength={8} value={clave2} onChange={(e) => setClave2(e.target.value)} required autoComplete="new-password" />
        <button className="btn">Guardar</button>
      </form>
      {msg?.error && <p className="error">{msg.error}</p>}
      {msg?.ok && <p className="pos">{msg.ok}</p>}
    </section>
  )
}
