import { Banknote, Landmark } from 'lucide-react'

// Catálogo de bancos y billeteras de Colombia con sus colores de marca.
// Los "logos" son insignias SVG con los colores y el nombre de cada entidad.
// Si quieres el logo oficial, guarda un archivo en public/bancos/<id>.svg (o .png)
// y pon `imagen: '/bancos/<id>.svg'` en la entrada correspondiente.
const NU_PATH = 'M7.2795 5.4336c-1.1815 0-2.1846.4628-2.9432 1.252h-.002c-.0541-.0022-.1074-.002-.162-.002-1.5436 0-2.9925.8835-3.699 2.2559-.3088.5996-.4234 1.2442-.459 1.9003-.0321.589 0 1.1863 0 1.7696v5.6523H3.184s.0022-2.784 0-5.1777c-.0014-1.6112-.0118-3.0471 0-3.3418.056-1.3937.4372-2.3053 1.1484-3.0508 2.3585.0018 3.8852 1.6091 3.9705 4.168.0196.5874.0254 3.7304.0254 3.7304v3.672h3.1678v-4.965c0-1.5007.0127-2.8006-.0918-3.6952-.292-2.5-1.821-4.168-4.1248-4.168zm8.3903.3008l-3.166.0039v4.9648c0 1.5009-.0127 2.8007.0919 3.6953.2921 2.5001 1.821 4.168 4.1248 4.168 1.1815 0 2.1846-.4628 2.9432-1.252.0003-.0003.0016.0004.002 0 .0542.0023.1093.002.164.002 1.5435 0 2.9905-.8835 3.6971-2.2558.3088-.5997.4233-1.2442.459-1.9004.032-.5889 0-1.1862 0-1.7695V5.7383H20.816s-.0022 2.784 0 5.1777c.0015 1.6113.0119 3.047 0 3.3418-.056 1.3935-.4372 2.3053-1.1483 3.0508-2.3586-.0018-3.8853-1.6091-3.9706-4.168-.0196-.5874-.0273-2.0437-.0273-3.7324Z'

export const BANCOS = [
  { id: 'nu', nombre: 'Nu', tipo: 'banco', fondo: '#820AD1', texto: '#fff', path: NU_PATH },
  { id: 'nequi', nombre: 'Nequi', tipo: 'billetera', fondo: '#200020', texto: '#FF2E9A', sigla: 'N' },
  { id: 'daviplata', nombre: 'Daviplata', tipo: 'billetera', fondo: '#E30613', texto: '#fff', sigla: 'DP' },
  { id: 'bbva', nombre: 'BBVA', tipo: 'banco', fondo: '#004481', texto: '#fff', sigla: 'BBVA' },
  { id: 'bancolombia', nombre: 'Bancolombia', tipo: 'banco', fondo: '#FDDA24', texto: '#2C2A29', sigla: 'B' },
  { id: 'uala', nombre: 'Ualá', tipo: 'banco', fondo: '#3E6BFD', texto: '#fff', sigla: 'U' },
  { id: 'davivienda', nombre: 'Davivienda', tipo: 'banco', fondo: '#ED1C27', texto: '#fff', sigla: 'D' },
  { id: 'bogota', nombre: 'Banco de Bogotá', tipo: 'banco', fondo: '#002E6D', texto: '#fff', sigla: 'BdB' },
  { id: 'efectivo', nombre: 'Efectivo', tipo: 'efectivo', fondo: '#15803D', texto: '#fff', Icono: Banknote },
  { id: 'otro', nombre: 'Otro', tipo: 'otro', fondo: '#334155', texto: '#fff', Icono: Landmark },
]
export const bancoPorId = (id) => BANCOS.find((b) => b.id === id)

export function BancoLogo({ banco, color, nombre, size = 36 }) {
  const b = bancoPorId(banco)
  const r = size * 0.28
  if (b?.imagen) return <img src={b.imagen} alt={b.nombre} width={size} height={size} style={{ borderRadius: r, flex: 'none' }} />
  if (!b) {
    // Cuenta sin banco: círculo con su color e inicial
    return (
      <svg width={size} height={size} viewBox="0 0 40 40" style={{ flex: 'none' }} aria-label={nombre}>
        <rect width="40" height="40" rx="11" fill={color || '#334155'} />
        <text x="20" y="26" textAnchor="middle" fontSize="17" fontWeight="700" fill="#fff" fontFamily="system-ui">{(nombre || '?')[0].toUpperCase()}</text>
      </svg>
    )
  }
  const sigla = b.sigla || ''
  const fs = sigla.length >= 4 ? 11 : sigla.length === 3 ? 13 : sigla.length === 2 ? 16 : 22
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" style={{ flex: 'none' }} aria-label={b.nombre}>
      <rect width="40" height="40" rx="11" fill={b.fondo} />
      {b.path ? <g transform="translate(8 8) scale(1)"><path d={b.path} fill={b.texto} /></g>
        : b.Icono ? <b.Icono x={8} y={8} size={24} color={b.texto} aria-hidden="true" />
        : <text x="20" y={20 + fs * 0.36} textAnchor="middle" fontSize={fs} fontWeight="800" fill={b.texto} fontFamily="system-ui, Arial" letterSpacing="-0.5">{sigla}</text>}
    </svg>
  )
}
