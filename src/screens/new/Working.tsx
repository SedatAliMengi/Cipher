import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Mode, Progress, SourceRef } from '../../../electron/types'
import { reducedMotion } from '../../components/motion'
import { Button } from '../../components/ui'
import { modeInk } from '../../lib/format'
import { workingLabel } from './sources'

// How long each line of the drawn page is, in percent; 0 is the space between two paragraphs
const PAGE = [92, 100, 96, 61, 0, 98, 91, 100, 94, 42, 0, 97, 100, 89, 95, 70]
const LINES = PAGE.filter(Boolean)
const LINE_MS = 170

// How many lines are marked. Works towards the real progress one line at a time, and never back: a batch may start its next file at 0.
function useMarkedLines(done: number, total: number) {
  const target = total ? Math.min(1, done / total) * LINES.length : 0
  const [marked, setMarked] = useState(target)
  useEffect(() => {
    if (marked >= target) return
    if (reducedMotion()) return setMarked(target)
    const timer = setTimeout(() => setMarked(Math.min(target, Math.floor(marked) + 1)), marked ? LINE_MS : 0)
    return () => clearTimeout(timer)
  }, [marked, target])
  return marked
}

function elapsed(since: number): string {
  const seconds = Math.max(0, Math.floor((Date.now() - since) / 1000))
  const minutes = Math.floor(seconds / 60)
  return minutes ? `${minutes} min ${seconds % 60} s` : `${seconds} s`
}

function Elapsed({ since }: { since: number }) {
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  return <p className="work-time">{elapsed(since)}</p>
}

// A page of the document with the pen going over it. Between two steps nothing is known, so the pen only stirs now and then:
// a few short movements a minute, instead of an animation that keeps the computer busy for the whole job.
function Page({ name, done, total, resting }: { name: string; done: number; total: number; resting: boolean }) {
  const marked = useMarkedLines(done, total)
  const pen = useRef<SVGSVGElement>(null)
  const line = Math.min(Math.floor(marked), LINES.length - 1)

  useEffect(() => {
    if (resting || reducedMotion()) return
    const timer = setInterval(() => {
      pen.current?.animate([{ transform: 'none' }, { transform: 'translate(5px, 4px) rotate(-5deg)', offset: 0.35 }, { transform: 'translate(-1px, -1px) rotate(1deg)', offset: 0.75 }, { transform: 'none' }], {
        duration: 900,
        easing: 'ease-in-out',
      })
    }, 5000)
    return () => clearInterval(timer)
  }, [resting])

  let index = -1
  return (
    <div className={resting ? 'sheet work-sheet work-resting' : 'sheet work-sheet'} aria-hidden="true">
      <p className="work-name">{name}</p>
      <div className="work-lines">
        {PAGE.map((width, i) => {
          if (!width) return <span key={i} className="work-gap" />
          const at = ++index
          const share = Math.max(0, Math.min(1, marked - at))
          return (
            <span key={i} className="work-line" style={{ width: `${width}%` }}>
              <span style={{ transform: `scaleX(${share})` }} />
              {/* Moves along with the end of the mark, on whichever line that is */}
              {at === line && (
                <span className="work-pen" style={{ transform: `translateX(${share * 100}%)` }}>
                  <svg ref={pen} width="50" height="62" viewBox="0 0 50 62">
                    {/* Drawn upside down, so the pen comes from below and never covers the marked lines */}
                    <g transform="matrix(1 0 0 -1 0 62)">
                      <path d="M1 61l4-13 9 6z" fill="var(--ink)" />
                      <path d="M4 48.5l6-11 14 9-8.5 9.5z" fill="var(--text-2)" />
                      <path d="M9.5 37.5L29 6a4 4 0 0 1 5.5-1.3l9 5.8a4 4 0 0 1 1.2 5.5L25 47.5z" fill="var(--line-strong)" />
                      <path d="M27.5 8.4L29 6a4 4 0 0 1 5.5-1.3l9 5.8a4 4 0 0 1 1.2 5.5l-1.6 2.5z" fill="var(--ink)" />
                    </g>
                  </svg>
                </span>
              )}
            </span>
          )
        })}
      </div>
    </div>
  )
}

type Props = {
  sources: SourceRef[]
  mode: Mode
  progress: Progress | null
  startedAt: number
  stopping: boolean
  onStop: () => void
}

function whatStopKeeps(mode: Mode, files: number): string {
  if (mode === 'ai-data') return 'If you stop, finished files are kept. A document Claude is still reading is not.'
  if (files > 1) return 'If you stop, finished files are kept, and so are the finished parts of a long document.'
  return 'If you stop, the parts Claude has finished are kept. If there are none yet, or a scan is still being read, nothing is saved.'
}

export function Working({ sources, mode, progress, startedAt, stopping, onStop }: Props) {
  const done = progress?.done ?? 0
  const total = progress?.total ?? 1
  // In a batch, `done` counts the finished files
  const file = sources[sources.length === total ? Math.min(Math.floor(done), total - 1) : 0]
  const percent = Math.min(100, Math.round((done / (total || 1)) * 100))
  return (
    <div className="page work" style={{ '--ink': modeInk(mode) } as CSSProperties}>
      <Page name={file?.name ?? ''} done={done} total={total} resting={stopping} />
      <div className="work-info">
        <h1 className="page-title">{workingLabel(mode, sources)}</h1>
        <p className="work-status" role="status">
          {stopping ? 'Stopping after the current step…' : (progress?.label ?? 'Starting…')}
        </p>
        <div className="visually-hidden" role="progressbar" aria-label="Job progress" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} />
        <Elapsed since={startedAt} />
        <Button onClick={onStop} disabled={stopping}>
          Stop
        </Button>
        <p className="work-note">{whatStopKeeps(mode, sources.length)}</p>
        <p className="work-note">You can use the rest of Cipher in the meantime.</p>
      </div>
    </div>
  )
}
