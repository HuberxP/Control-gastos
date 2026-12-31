import { Pencil } from 'lucide-react'
import { cambiarMarcaciones } from '../../lib/data'
import { useGuardar } from '../../lib/guardar'
import { diaIso, horas } from '../../lib/laboral'
import { TIPOS, horaDe } from '../../lib/nomina'
import { fechaLarga } from '../../lib/format'
import { hora12, turnoTexto } from '../../lib/nominaTexto'

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const nombre = Object.fromEntries(TIPOS)
const TIPO = (x) => (x.extra ? `extra_${x.dom ? 'dom_' : ''}${x.noc ? 'noc' : 'diu'}` : x.dom ? (x.noc ? 'Dom/fest nocturna' : 'Dom/fest diurna') : x.noc ? 'ord_noc' : 'ord_diu')

function porTipo(tramos) {
  const m = {}
  for (const x of tramos) { const k = TIPO(x); m[k] = (m[k] || 0) + x.min }
  return Object.entries(m).map(([k, min]) => [nombre[k] ?? k, min, k.startsWith('extra')])
}

// Tabla por día: marcas, turno, horas adicionales y horas por tipo. En el celular cada día es un bloque.
export default function TablaDias({ e, onEditar, onCambio }) {
  const { ocupado, error, guardar } = useGuardar()
  const compensar = (t, compensatorio) => guardar(async () => { await cambiarMarcaciones(t.filas.map((f) => f.id), { compensatorio }); await onCambio() })
  if (!e.turnos.length) return <p className="tenue">No hay turnos registrados en este periodo.</p>
  return (
    <>
      {error && <p className="error">{error}</p>}
      <table className="tabla-dias">
        <thead><tr><th>Día</th><th>Marcas</th><th>Turno</th><th>Adicionales</th><th>Horas por tipo</th><th><span className="solo-lector">Editar</span></th></tr></thead>
        <tbody>
          {[...e.turnos].reverse().map((t) => {
            const dom = t.tramos.some((x) => x.dom)
            const avisos = e.avisos.filter((a) => a.dia === t.dia && !['semana', 'salario'].includes(a.tipo))
            const hora = (m) => (m == null ? null : hora12(horaDe(m)))
            return (
              <tr key={`${t.filas[0].id}-${t.entrada}`} className={t.estado}>
                <td className="td-dia"><b>{DIAS[diaIso(t.dia) - 1]} {fechaLarga(t.dia)}</b>{dom && <span className="chip">{diaIso(t.dia) === 7 ? 'Domingo' : t.tramos[0].dom ? 'Festivo' : 'Pasa a dom/fest'}</span>}</td>
                <td className="td-marcas">{hora(t.entrada) ?? <b className="naranja">Falta</b>} – {hora(t.salida) ?? (t.estado === 'en_curso' ? 'en curso' : <b className="naranja">Falta</b>)}</td>
                <td className="td-turno">{t.estado === 'incompleto' ? <span className="chip naranja">Incompleto</span> : t.turno ? <>{turnoTexto(t.turno)}{t.manual && <span className="chip">corregido</span>}</> : ''}</td>
                <td className="td-adicional">{t.adicionales > 0 && <span className="chip naranja">+{t.adicionales} h</span>}</td>
                <td className="td-tipos">
                  {t.minutos > 0 && <b>{horas(t.minutos)}</b>}
                  {porTipo(t.tramos).map(([n, min, extra]) => <span key={n} className={'chip' + (extra ? ' naranja' : '')}>{n} {horas(min)}</span>)}
                  {avisos.map((a) => <small key={a.texto} className="tenue">{a.texto}</small>)}
                  {t.tramos.some((x) => x.dom && !x.extra) && (
                    <label className="compensatorio">¿Hubo día compensatorio?
                      <select value={t.compensatorio == null ? '' : t.compensatorio ? 'si' : 'no'} disabled={ocupado} onChange={(ev) => compensar(t, ev.target.value === '' ? null : ev.target.value === 'si')}>
                        <option value="">No sé</option><option value="si">Sí</option><option value="no">No</option>
                      </select>
                    </label>
                  )}
                </td>
                <td className="td-editar">{t.filas.map((f) => <button key={f.id} type="button" className="btn-icono" onClick={() => onEditar(f, t)} aria-label={`Editar turno del ${fechaLarga(t.dia)}`}><Pencil size={16} aria-hidden="true" /></button>)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </>
  )
}
