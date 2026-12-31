import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getColilla, guardarColilla } from '../../lib/data'
import { useAsync } from '../../lib/useAsync'
import { useGuardar, BotonGuardar } from '../../lib/guardar'
import InputMonto from '../../lib/InputMonto'
import { money } from '../../lib/format'
import { diferencia, lineasComparables } from '../../lib/nomina'
import { Valor } from './Pago'

// El usuario escribe lo que le pagaron y ve la diferencia por concepto. Queda guardado por quincena.
export default function CompararColilla({ e, quincena }) {
  const guardado = useAsync(() => getColilla(quincena), [quincena], 'colilla-manual')
  const [pagado, setPagado] = useState({})
  const [mas, setMas] = useState([]) // conceptos que la estimación no trae y el usuario agrega
  const { ocupado, error, guardar } = useGuardar()
  useEffect(() => { setPagado(guardado.data ?? {}); setMas([]) }, [guardado.data, quincena])

  const lineas = lineasComparables(e)
  const visible = (l) => Math.abs(l.estimado.max) >= 1 || Math.abs(l.estimado.min) >= 1 || pagado[l.clave] != null || mas.includes(l.clave)
  const escritas = Object.fromEntries(Object.entries(pagado).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, Number(v)]))
  if (guardado.loading) return <p className="tenue">Cargando…</p>
  return (
    <form onSubmit={(ev) => { ev.preventDefault(); guardar(() => guardarColilla(quincena, escritas), 'Colilla guardada') }}>
      <p className="tenue">Escriba lo que dice su colilla. La diferencia es lo pagado menos lo estimado: en rojo, le pagaron menos.</p>
      <table className="tabla-comparar">
        <thead><tr><th>Concepto</th><th>Estimado</th><th>Pagado</th><th>Diferencia</th></tr></thead>
        <tbody>
          {lineas.filter(visible).map((l) => {
            const d = diferencia(escritas[l.clave] ?? null, l.estimado)
            const contra = d != null && (l.resta ? d > 0 : d < 0)
            return (
              <tr key={l.clave} className={l.clave === 'neto' ? 'total' : ''}>
                <td>{l.nombre}</td><td><Valor v={l.estimado} /></td>
                <td><InputMonto value={pagado[l.clave] ?? ''} onChange={(ev) => setPagado({ ...pagado, [l.clave]: ev.target.value })} aria-label={`Pagado: ${l.nombre}`} /></td>
                <td className={d == null || Math.abs(d) < 1 ? '' : contra ? 'neg' : 'pos'}>{d == null ? '' : Math.abs(d) < 1 ? 'Igual' : `${d > 0 ? '+' : '−'}${money(Math.abs(d))}`}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {lineas.some((l) => !visible(l)) && (
        <label>Agregar otro concepto de la colilla
          <select value="" onChange={(ev) => setMas([...mas, ev.target.value])}>
            <option value="">Elija un concepto</option>
            {lineas.filter((l) => !visible(l)).map((l) => <option key={l.clave} value={l.clave}>{l.nombre}</option>)}
          </select>
        </label>
      )}
      {(error || guardado.error) && <p className="error">{error || guardado.error}</p>}
      <div className="fila-fin"><Link className="btn-sec" to="/jornada/colilla">Revisar PDF contra la ley</Link><BotonGuardar ocupado={ocupado}>Guardar</BotonGuardar></div>
    </form>
  )
}
