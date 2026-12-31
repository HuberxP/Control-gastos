import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Pencil, RotateCcw } from 'lucide-react'
import { borrarAjuste, guardarAjuste } from '../../lib/data'
import { useGuardar, BotonGuardar } from '../../lib/guardar'
import InputMonto from '../../lib/InputMonto'
import { money } from '../../lib/format'
import { factorTexto, filasPago, horasTexto, quincenaTexto, rangoTexto } from '../../lib/nominaTexto'

const ETIQUETA = { ajustado: 'ajustado', sin_configurar: 'sin configurar', no_aplica: 'no aplica' }

// Una cifra, o un rango que solo se parte entre sus dos valores.
export function Valor({ v, resta }) {
  const [a, b] = rangoTexto(v).split(' a ')
  const signo = resta && '−'
  return b ? <span className="rango"><span>{signo}{a} a</span> <span>{signo}{b}</span></span> : <>{signo}{a}</>
}

// Tabla de pago: concepto, horas, factor y valor. Con `onAjustar` cada ingreso o descuento se puede cambiar solo en esa quincena.
export function TablaPago({ e, onAjustar }) {
  return (
    <table className="tabla-pago">
      <thead><tr><th>Concepto</th><th>Horas</th><th>Factor</th><th>Valor</th></tr></thead>
      <tbody>
        {filasPago(e, { todos: !!onAjustar }).map((f) => {
          const origen = f.concepto?.origen
          const apagado = origen === 'sin_configurar' || origen === 'no_aplica'
          return (
            <tr key={f.clave} className={f.total ? 'total' : ''}>
              <td>
                {onAjustar && f.concepto
                  ? <button type="button" className="enlace concepto-ajustar" onClick={() => onAjustar(f.concepto)} aria-label={`Cambiar ${f.nombre} solo en esta quincena`}>{f.nombre} <Pencil size={13} aria-hidden="true" /></button>
                  : f.nombre}
                {ETIQUETA[origen] && <span className={'chip' + (origen === 'ajustado' ? ' naranja' : '')}>{ETIQUETA[origen]}</span>}
                {f.nota && <small className="tenue">{f.nota}</small>}
              </td>
              <td>{f.min ? horasTexto(f.min) : ''}</td>
              <td>{f.factores ? factorTexto(f.factores) : ''}</td>
              <td className={f.resta && !apagado ? 'neg' : ''}>{apagado ? money(0) : <Valor v={f.valor} resta={f.resta} />}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

// "Cambiar solo en esta quincena": reemplaza el valor de Configuración únicamente ahí.
export function FormAjuste({ concepto, quincena, onClose, onSaved }) {
  const [valor, setValor] = useState(concepto.valor || '')
  const { ocupado, error, guardar } = useGuardar()
  const ajustado = concepto.origen === 'ajustado'
  const base = ajustado ? concepto.configurado : concepto
  return (
    <div className="modal-fondo" onClick={onClose}>
      <form className="tarjeta modal" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); guardar(async () => { await guardarAjuste(concepto.id, quincena, Number(valor) || 0); onSaved() }, 'Valor cambiado solo en esta quincena') }}>
        <h3>{concepto.nombre}</h3>
        <p className="tenue">Cambiar solo en la {quincenaTexto(quincena)}. Las demás quincenas siguen con el valor de Configuración.</p>
        <label>Valor en esta quincena<InputMonto className="input-monto" min={0} value={valor} onChange={(e) => setValor(e.target.value)} autoFocus /></label>
        <small className="tenue">En Configuración: {base.origen === 'sin_configurar' ? 'sin configurar' : base.origen === 'no_aplica' ? 'no aplica en esta quincena' : money(base.valor)}.
          {concepto.tipo === 'ingreso' && ` ${concepto.suma_base ? 'Suma' : 'No suma'} a salud y pensión.`} <Link to="/jornada/configuracion">Cambiar para todas</Link></small>
        {error && <p className="error">{error}</p>}
        {ajustado && <button type="button" className="btn-sec" disabled={ocupado} onClick={() => guardar(async () => { await borrarAjuste(concepto.id, quincena); onSaved() }, 'Vuelve al valor de Configuración')}><RotateCcw size={18} aria-hidden="true" /> Volver al valor de Configuración</button>}
        <div className="fila-fin"><button type="button" className="btn-sec" onClick={onClose}>Cancelar</button><BotonGuardar ocupado={ocupado}>Guardar</BotonGuardar></div>
      </form>
    </div>
  )
}
