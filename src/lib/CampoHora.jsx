// `onChange(hora, 'ampm')` avisa cuando lo que se tocó fue AM/PM.
// Hora con hora (1-12), minutos y botones AM/PM. Valor interno en formato 24 h "HH:MM" ('' = vacía).
export default function CampoHora({ valor, onChange, etiqueta, opcional }) {
  const [h24, m] = valor ? valor.split(':').map(Number) : [null, null]
  const pm = h24 != null && h24 >= 12
  const h12 = h24 == null ? '' : ((h24 + 11) % 12) + 1
  const armar = (h, mi, esPm, campo) => {
    if (h === '' || h == null) return onChange('')
    const hh = (Number(h) % 12) + (esPm ? 12 : 0)
    onChange(`${String(hh).padStart(2, '0')}:${String(mi ?? 0).padStart(2, '0')}`, campo)
  }
  return (
    <div className="campo campo-hora">
      <span className="campo-titulo">{etiqueta}</span>
      <div className="hora-fila">
        <select value={h12} onChange={(e) => armar(e.target.value, m, pm)} aria-label={etiqueta + ' (hora)'}>
          {opcional && <option value="">--</option>}
          {Array.from({ length: 12 }, (_, i) => i + 1).map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <span className="hora-sep">:</span>
        <select value={m ?? ''} onChange={(e) => armar(h12 || 12, Number(e.target.value), pm)} aria-label={etiqueta + ' (minutos)'} disabled={h24 == null}>
          {h24 == null && <option value="">--</option>}
          {Array.from({ length: 60 }, (_, i) => i).map((x) => <option key={x} value={x}>{String(x).padStart(2, '0')}</option>)}
        </select>
        <div className="ampm" role="radiogroup" aria-label="a. m. o p. m.">
          {[['AM', false], ['PM', true]].map(([l, v]) => (
            <button key={l} type="button" role="radio" aria-checked={h24 != null && pm === v} className={h24 != null && pm === v ? 'activo' : ''} onClick={() => armar(h12 || (v ? 12 : 6), m, v, 'ampm')}>{l}</button>
          ))}
        </div>
      </div>
    </div>
  )
}
