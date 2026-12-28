import { useMemo, useRef, useState } from 'react'

// Buscador de personas/entidades con coincidencia parcial (ignora mayúsculas y tildes).
// Si no existe, ofrece crearla con el texto escrito. También lo usa la despensa para sus productos.
const normal = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

export default function BuscadorTercero({ terceros, valor, onElegir, onCrear, placeholder = 'Buscar persona o entidad…', requerido, onTexto }) {
  const actual = terceros.find((t) => String(t.id) === String(valor))
  const [texto, setTexto] = useState('')
  const [abierto, setAbierto] = useState(false)
  const ref = useRef(null)

  const resultados = useMemo(() => {
    const q = normal(texto)
    const lista = q ? terceros.filter((t) => normal(t.nombre).includes(q)) : terceros
    return lista.slice(0, 8)
  }, [texto, terceros])
  const existeExacto = terceros.some((t) => normal(t.nombre) === normal(texto))

  const elegir = (t) => { onElegir(t.id); setTexto(''); setAbierto(false) }
  const crear = async () => {
    const nombre = texto.trim().replace(/^./, (c) => c.toUpperCase())
    const t = await onCrear(nombre)
    if (t) elegir(t)
  }

  if (actual && !abierto) {
    return (
      <div className="tercero-elegido">
        <span className="avatar">{actual.nombre[0].toUpperCase()}</span>
        <b>{actual.nombre}</b>
        <button type="button" className="btn-link" onClick={() => { setAbierto(true); setTimeout(() => ref.current?.focus(), 0) }}>Cambiar</button>
        {!requerido && <button type="button" className="btn-link tenue" onClick={() => onElegir('')}>Quitar</button>}
      </div>
    )
  }

  return (
    <div className="buscador" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setAbierto(false) }}>
      <input ref={ref} value={texto} placeholder={placeholder} onFocus={() => setAbierto(true)}
        onChange={(e) => { setTexto(e.target.value); setAbierto(true); onTexto?.(e.target.value) }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); if (resultados[0] && (existeExacto || !texto.trim())) elegir(resultados[0]); else if (texto.trim()) crear() }
        }} />
      {abierto && (
        <ul className="buscador-lista">
          {resultados.map((t) => (
            <li key={t.id}><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => elegir(t)}><span className="avatar">{t.nombre[0].toUpperCase()}</span>{t.nombre}</button></li>
          ))}
          {texto.trim() && !existeExacto && (
            <li><button type="button" className="crear" onMouseDown={(e) => e.preventDefault()} onClick={crear}>＋ Crear “{texto.trim()}”</button></li>
          )}
          {!texto.trim() && resultados.length === 0 && <li className="tenue vacio-lista">Escriba un nombre para crearlo.</li>}
        </ul>
      )}
    </div>
  )
}
