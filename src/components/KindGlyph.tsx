import type { ReactNode } from 'react'
import type { Mode } from '../../electron/types'
import { modeInk } from '../lib/format'

const line = (y: number, to: number, from = 3) => <path d={`M${from} ${y}H${to}`} />

// A tiny drawing of what each kind of result looks like. The part in the mode's ink is what sets it apart; the rest is ordinary text.
const DRAWINGS: Record<Mode, { rest: ReactNode; inked: ReactNode }> = {
  'student-summary': { inked: line(5, 19), rest: <>{line(11, 25)}{line(17, 21)}</> },
  flashcards: { inked: <rect x="9" y="7.5" width="16" height="11" rx="2" />, rest: <path d="M19 4.5V4.4A1.9 1.9 0 0 0 17.1 2.5H4.9A1.9 1.9 0 0 0 3 4.4v7.2a1.9 1.9 0 0 0 1.9 1.9H6" /> },
  quiz: { inked: <><circle cx="5.5" cy="11" r="2.5" fill="currentColor" />{line(11, 25, 12)}</>, rest: <><circle cx="5.5" cy="3.5" r="2" />{line(3.5, 21, 12)}<circle cx="5.5" cy="18.5" r="2" />{line(18.5, 19, 12)}</> },
  'academic-research': { inked: <path d="M14 5v13" />, rest: <path d="M14 5C11 3 7 2.8 3 3.5v12.7c4-.7 8-.4 11 1.8 3-2.2 7-2.5 11-1.8V3.5C21 2.8 17 3 14 5z" /> },
  'knowledge-base': { inked: <path d="M4 3.2v15.6" />, rest: <>{line(5, 25, 10)}{line(11, 21, 10)}{line(17, 24, 10)}</> },
  analytics: { inked: <path d="M21.5 18V4" />, rest: <><path d="M6.5 18v-5M14 18V9" /></> },
  'plain-text': { inked: <path d="M4 7V4h11v3M9.5 4v14M7 18h5" />, rest: <>{line(11, 25, 18)}{line(17.5, 25, 18)}</> },
  'ai-data': { inked: line(5, 17), rest: <>{line(11, 25, 9)}{line(17, 22, 9)}</> },
}

export function KindGlyph({ mode, size = 28 }: { mode: Mode; size?: number }) {
  const drawing = DRAWINGS[mode] ?? DRAWINGS['student-summary']
  return (
    <svg className="glyph" width={size} height={(size * 22) / 28} viewBox="0 0 28 22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <g opacity="0.45">{drawing.rest}</g>
      <g style={{ color: modeInk(mode) }} stroke="currentColor" strokeWidth="2.6">
        {drawing.inked}
      </g>
    </svg>
  )
}
