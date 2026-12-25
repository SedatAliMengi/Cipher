import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Mode } from '../electron/types'
import { reducedMotion } from '../src/components/motion'
import { modeInk, modeLabel } from '../src/lib/format'

// The report on the left, and on the right what comes out of the passage the pen has just marked
const DEMOS: { mode: Mode; result: ReactNode }[] = [
  { mode: 'student-summary', result: <p>People use the shared bikes twice as much as planned.</p> },
  {
    mode: 'flashcards',
    result: (
      <>
        <p>Why are the racks empty by nine?</p>
        <p className="demo-back">Most people ride to the station at the same time.</p>
      </>
    ),
  },
  {
    mode: 'quiz',
    result: (
      <>
        <p>What cost the city the most?</p>
        <ul>
          <li>Repairing damaged bikes</li>
          <li className="demo-right">Moving bikes between stations</li>
          <li>Building new stations</li>
        </ul>
      </>
    ),
  },
]

const MARK_MS = 1100
const NEXT_MS = 5600

export default function Hero() {
  const [at, setAt] = useState(0)
  // Runs by itself until someone chooses, and rests while the pointer is on it
  const [playing, setPlaying] = useState(() => !reducedMotion())
  const [resting, setResting] = useState(false)
  const sheet = useRef<HTMLDivElement>(null)
  const pen = useRef<SVGSVGElement>(null)

  useEffect(() => {
    if (!playing || resting) return
    const timer = setInterval(() => {
      if (!document.hidden) setAt((n) => (n + 1) % DEMOS.length)
    }, NEXT_MS)
    return () => clearInterval(timer)
  }, [playing, resting, at])

  // The pen follows the mark over every line the passage takes, wherever the text happens to break
  useLayoutEffect(() => {
    const paper = sheet.current
    const passage = paper?.querySelector<HTMLElement>('[data-on]')
    if (!paper || !passage || !pen.current || reducedMotion()) return
    const box = paper.getBoundingClientRect()
    const lines = [...passage.getClientRects()].filter((r) => r.width > 1)
    const total = lines.reduce((sum, r) => sum + r.width, 0)
    if (!total) return
    let done = 0
    const frames: Keyframe[] = lines.flatMap((line) => {
      const y = line.bottom - box.top - 5
      const start = done / total
      done += line.width
      return [
        { offset: start, transform: `translate(${line.left - box.left}px, ${y}px)` },
        { offset: Math.min(1, done / total), transform: `translate(${line.right - box.left}px, ${y}px)` },
      ]
    })
    const moves = [
      pen.current.animate(frames, { duration: MARK_MS, delay: 250, fill: 'both' }),
      pen.current.animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: MARK_MS + 450, delay: 150, fill: 'both' }),
    ]
    return () => moves.forEach((move) => move.cancel())
  }, [at])

  const demo = DEMOS[at]
  const passage = (n: number, text: string) => (
    <span className="passage" data-on={at === n ? '' : undefined} style={{ '--ink': modeInk(DEMOS[n].mode), '--mark-ms': `${MARK_MS}ms` } as CSSProperties}>
      {text}
    </span>
  )

  return (
    <div className="demo" style={{ '--ink': modeInk(demo.mode) } as CSSProperties} onPointerEnter={() => setResting(true)} onPointerLeave={() => setResting(false)}>
      <div className="sheet demo-sheet" ref={sheet}>
        <h2>City bikes, one year on</h2>
        <p>
          In the first year, residents made far more trips than planned. {passage(0, 'A total of 2.1 million trips was recorded. The plan had expected 1 million.')} Most of them lasted less than 12 minutes.
        </p>
        <p>
          {passage(1, "By nine o'clock, a third of the racks are empty, because most people ride from home to the station at the same time.")} In the evening the bikes come back.
        </p>
        <p>Repairs cost less than expected, because fewer bikes were damaged. {passage(2, 'Moving bikes between stations cost 520,000 euros and was the largest single expense.')}</p>
        <svg ref={pen} className="demo-pen" width="44" height="56" viewBox="0 0 50 62" aria-hidden="true">
          <g transform="matrix(1 0 0 -1 0 62)">
            <path d="M1 61l4-13 9 6z" fill="var(--ink)" />
            <path d="M4 48.5l6-11 14 9-8.5 9.5z" fill="var(--text-2)" />
            <path d="M9.5 37.5L29 6a4 4 0 0 1 5.5-1.3l9 5.8a4 4 0 0 1 1.2 5.5L25 47.5z" fill="var(--line-strong)" />
            <path d="M27.5 8.4L29 6a4 4 0 0 1 5.5-1.3l9 5.8a4 4 0 0 1 1.2 5.5l-1.6 2.5z" fill="var(--ink)" />
          </g>
        </svg>
      </div>
      <div className="demo-out">
        <div className="demo-kinds" role="group" aria-label="Show an example of">
          {DEMOS.map(({ mode }, i) => (
            <button
              key={mode}
              type="button"
              aria-pressed={i === at}
              style={{ '--ink': modeInk(mode) } as CSSProperties}
              onClick={() => {
                setPlaying(false)
                setAt(i)
              }}
            >
              <span className="inked">{modeLabel(mode)}</span>
            </button>
          ))}
        </div>
        <div key={at} className="demo-result">
          {demo.result}
        </div>
      </div>
    </div>
  )
}
