// Silueta de lo que está por aparecer: `cifras` tarjetas pequeñas y `filas` renglones.
export default function Cargando({ cifras = 0, filas = 4 }) {
  return (
    <div className="esqueleto" role="status" aria-label="Cargando">
      {cifras > 0 && <div className="kpis">{Array.from({ length: cifras }, (_, i) => <div key={i} className="tarjeta kpi"><i style={{ width: '55%' }} /><i className="alto" style={{ width: '80%' }} /></div>)}</div>}
      {filas > 0 && <div className="tarjeta">{Array.from({ length: filas }, (_, i) => <div key={i} className="esqueleto-fila"><i className="cuadro" /><span><i style={{ width: 70 - (i % 3) * 12 + '%' }} /><i style={{ width: 45 - (i % 2) * 10 + '%' }} /></span></div>)}</div>}
    </div>
  )
}
