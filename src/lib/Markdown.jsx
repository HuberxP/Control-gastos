// Markdown muy básico (títulos, viñetas, negritas) sin dependencias extra y sin HTML crudo.
export default function Markdown({ texto }) {
  const inline = (s) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p))
  return (
    <div className="md">
      {texto.split('\n').map((l, i) => {
        if (/^#{1,6}\s/.test(l)) return <h4 key={i}>{inline(l.replace(/^#+\s/, ''))}</h4>
        if (/^\s*([-*]|\d+\.)\s/.test(l)) return <li key={i}>{inline(l.replace(/^\s*([-*]|\d+\.)\s/, ''))}</li>
        if (!l.trim()) return <br key={i} />
        return <p key={i}>{inline(l)}</p>
      })}
    </div>
  )
}
