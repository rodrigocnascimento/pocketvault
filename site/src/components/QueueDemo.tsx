import { useEffect, useState } from 'react'

const GAMES: [string, number][] = [
  ['Castlevania: Symphony of the Night', 742],
  ['Chrono Trigger', 4.1],
  ['Metal Slug X', 58],
  ['Super Metroid', 3.2],
  ['Crash Bandicoot', 498],
  ['Street Fighter Alpha 3', 76],
]
const STATES = [
  ['ok', 'verificado'],
  ['cp', 'copiando'],
  ['', 'pendente'],
  ['', 'pendente'],
] as const

const fmt = (n: number) => n.toFixed(1).replace('.', ',')

/** Fila de cópia de mentirinha, só para ilustrar o herói. */
export function QueueDemo() {
  const [s, set] = useState({ i: 0, p: 60, free: 43.2 })

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => {
      set(({ i, p, free }) => {
        const np = p + 7
        if (np < 100) return { i, p: np, free }
        const mb = GAMES[(i + 1) % GAMES.length][1]
        return { i: (i + 1) % GAMES.length, p: 0, free: Math.max(1, free - mb / 1000) }
      })
    }, 180)
    return () => clearInterval(t)
  }, [])

  return (
    <aside className="queue" aria-label="Exemplo da fila de cópia">
      <h4>
        Fila de cópia <span>{(s.i % 4) + 1} de 4</span>
      </h4>
      {STATES.map(([cls, label], k) => {
        const [name] = GAMES[(s.i + k) % GAMES.length]
        const w = k === 0 ? 100 : k === 1 ? s.p : 0
        return (
          <div className="job" key={k}>
            <span className="n">{name}</span>
            <span className={`st ${cls}`}>{label}</span>
            <div className="prog">
              <i style={{ width: `${w}%` }} />
            </div>
          </div>
        )
      })}
      <div className="space">
        Livre no cartão <b>{fmt(s.free)} GB</b>
      </div>
    </aside>
  )
}
