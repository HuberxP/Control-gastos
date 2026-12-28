import { Component, lazy } from 'react'
import { RefreshCw } from 'lucide-react'

const CLAVE = 'cg_recarga_version'
const ESPERA_MS = 30_000

// Cada sección se descarga al abrirla, en un archivo cuyo nombre cambia con cada publicación.
// Si la app quedó abierta con la versión anterior, ese archivo ya no existe: se recarga una
// vez para tomar la versión nueva, en la misma sección. Si vuelve a fallar enseguida (por
// ejemplo, sin conexión), el error pasa a LimiteError en lugar de recargar sin fin.
export const cargarPagina = (importar) => Object.assign(lazy(async () => {
  try {
    return await importar()
  } catch (e) {
    if (Date.now() - Number(sessionStorage.getItem(CLAVE)) < ESPERA_MS) throw e
    sessionStorage.setItem(CLAVE, String(Date.now()))
    window.location.reload()
    return new Promise(() => {}) // conserva la pantalla actual mientras recarga
  }
}), {
  // Descarga anticipada: si falla no se avisa ni se recarga; se intenta otra vez al abrir la sección.
  precargar: () => importar().catch(() => {}),
})

// Sin esto, un error en una sección desmonta toda la app y deja la pantalla en negro.
// Al cambiar de ruta se limpia el error, así el menú sigue sirviendo.
export class LimiteError extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) { return { error } }

  componentDidUpdate(previo) {
    if (this.state.error && previo.ruta !== this.props.ruta) this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <section className="tarjeta vacio" role="alert">
        <h3>No se pudo abrir esta sección</h3>
        <p className="tenue">Revise su conexión y recargue la aplicación. Sus datos guardados no se ven afectados.</p>
        <button className="btn" onClick={() => window.location.reload()}><RefreshCw size={18} aria-hidden="true" /> Recargar</button>
      </section>
    )
  }
}
