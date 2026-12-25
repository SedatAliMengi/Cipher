import type { QuizQuestion } from '../../../electron/types'
import { positions } from './useStored'

// `round` is what is being asked now: every question, or the ones missed before. `picks` holds the chosen option of each.
export type QuizSession = { round: number[]; at: number; picks: Record<number, number> }

export const newRound = (questions: number[]): QuizSession => ({ round: questions, at: 0, picks: {} })

export function readSession(saved: unknown, questions: QuizQuestion[]): QuizSession {
  const { round, at, picks } = (saved ?? {}) as Record<string, unknown>
  const asked = positions(round, questions.length)
  if (!asked.length) return newRound(questions.map((_, i) => i))
  const valid = Object.entries((picks ?? {}) as Record<string, unknown>).filter(([i, pick]) => asked.includes(Number(i)) && questions[Number(i)].options[pick as number] !== undefined)
  const answers = Object.fromEntries(valid) as Record<number, number>
  // Everything before the current question must have an answer, or the score would count it as wrong
  const open = asked.findIndex((i) => answers[i] === undefined)
  const last = open === -1 ? asked.length : open
  return { round: asked, at: Number.isInteger(at) ? Math.min(Math.max(at as number, 0), last) : last, picks: answers }
}
