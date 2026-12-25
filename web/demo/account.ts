// The stand-in for accounts, plans and daily limits. Everything stays in this browser.
import { useSyncExternalStore } from 'react'
import type { DocumentMode, RunSummary, Settings } from '../../electron/types'
import { SELLING } from '../config'
import { TITLE } from './results'
import { record, recordVisit, site, useSite } from './site'

export type Plan = 'free' | 'plus'
export type Person = { name: string; email: string }
export type SavedRun = RunSummary & { mode: DocumentMode; deleted?: boolean; useful?: boolean }

type State = {
  person: Person | null
  plan: Plan
  // The kinds made today, in order
  today: DocumentMode[]
  day: string
  runs: SavedRun[]
  settings: Settings
}

// Example numbers, not decided yet. How many free results a day there are is set on the admin page.
export const PLANS = {
  free: { name: 'Free', pages: 50, files: 3 },
  plus: { name: 'Plus', perDay: 100, pages: 500, files: 50, monthly: 6, yearly: 60 },
} as const

// What the six days before today look like in the usage chart
export const EARLIER = [2, 0, 3, 1, 3, 1]

const KEY = 'cipher-preview'
const day = () => new Date().toDateString()

function exampleRuns(): SavedRun[] {
  const modes: DocumentMode[] = ['quiz', 'flashcards', 'student-summary', 'analytics', 'knowledge-base', 'academic-research', 'plain-text']
  const hoursAgo = [0.4, 0.6, 1, 27, 30, 98, 420]
  return modes.map((mode, i) => {
    const at = new Date(Date.now() - hoursAgo[i] * 3_600_000).toISOString()
    return { id: `example-${mode}`, kind: 'document', mode, origin: 'run', title: TITLE, sources: ['city-bikes-report.pdf'], createdAt: at, updatedAt: at, costUsd: null }
  })
}

const fresh = (): State => ({
  person: null,
  plan: 'free',
  today: ['student-summary'],
  day: day(),
  runs: exampleRuns(),
  settings: { defaultMode: 'student-summary', options: { amount: 'normal', review: true, extras: true, content: 'auto', thorough: false, readVisuals: false } },
})

function load(): State {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as State | null
    if (!saved || !Array.isArray(saved.runs) || !Array.isArray(saved.today)) return fresh()
    const state: State = { ...fresh(), ...saved, plan: SELLING ? saved.plan : 'free' }
    return state.day === day() ? state : { ...state, day: day(), today: [] }
  } catch {
    return fresh()
  }
}

let state = load()
const listeners = new Set<() => void>()

export const account = () => state

export function change(next: Partial<State>) {
  state = { ...state, ...next }
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // A full or blocked storage only means the preview forgets on reload
  }
  for (const listener of listeners) listener()
}

export const startOver = () => change(fresh())
export function signIn(person: Person) {
  change({ person })
  recordVisit(person.email)
}
export const signOut = () => change({ person: null })

const perDayOf = (plan: Plan, free: number) => (plan === 'free' ? free : PLANS.plus.perDay)
export const leftToday = () => Math.max(0, perDayOf(state.plan, site().perDay) - state.today.length)

export function usePerDay() {
  const { plan } = useAccount()
  return perDayOf(plan, useSite().perDay)
}

// "Was this useful?", asked once for each result
export function rate(id: string, useful: boolean) {
  const run = state.runs.find((r) => r.id === id)
  if (!run || run.useful !== undefined) return
  change({ runs: state.runs.map((r) => (r === run ? { ...r, useful } : r)) })
  record({ kind: 'rating', mode: run.mode, good: useful })
}

export function useAccount(): State {
  return useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, account)
}
