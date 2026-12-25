// The stand-in for what the server will count and what the owner can change. It counts only what happens in this browser,
// and tabs of the same browser see each other's changes at once. No document names and no email addresses are recorded.
import { useSyncExternalStore } from 'react'
import type { DocumentMode } from '../../electron/types'

export type SiteEvent = { at: number } & (
  | { kind: 'view'; page: string }
  // Once a day for each person, however often they come
  | { kind: 'visit'; who: string }
  | { kind: 'result'; who: string; mode: DocumentMode; costUsd: number }
  | { kind: 'failed'; who: string; mode: DocumentMode }
  | { kind: 'rating'; mode: DocumentMode; good: boolean }
)
export const REPORT_KINDS = { broken: "Something doesn't work", wrong: 'A result is wrong', idea: 'An idea' } as const
export type Report = { id: string; at: number; about: keyof typeof REPORT_KINDS; text: string; page: string; done?: boolean }

type State = {
  events: SiteEvent[]
  reports: Report[]
  paused: boolean
  // Free results a day for each person
  perDay: number
  // The most Claude may cost in a month
  capUsd: number
}

const KEY = 'cipher-preview-site'
const MOST_EVENTS = 5000
const fresh = (): State => ({ events: [], reports: [], paused: false, perDay: 3, capUsd: 5 })

function load(): State {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as State | null
    return saved && Array.isArray(saved.events) && Array.isArray(saved.reports) ? { ...fresh(), ...saved } : fresh()
  } catch {
    return fresh()
  }
}

let state = load()
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((listener) => listener())

window.addEventListener('storage', (e) => {
  if (e.key !== KEY && e.key !== null) return
  state = load()
  tell()
})

export const site = () => state

export function changeSite(next: Partial<State>) {
  state = { ...state, ...next }
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // A full or blocked storage only means the numbers are gone after a reload
  }
  tell()
}

export function useSite(): State {
  return useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, site)
}

// Leaves "at" out of every kind of event
type NewEvent = SiteEvent extends infer E ? (E extends SiteEvent ? Omit<E, 'at'> : never) : never
export const record = (event: NewEvent) => changeSite({ events: [...state.events, { ...event, at: Date.now() } as SiteEvent].slice(-MOST_EVENTS) })

// Tells people apart without keeping their address here
export function idOf(email: string) {
  let hash = 5381
  for (const letter of email.toLowerCase()) hash = (hash * 33 + letter.charCodeAt(0)) >>> 0
  return hash.toString(36)
}

const today = () => new Date().setHours(0, 0, 0, 0)

export function recordVisit(email: string) {
  const who = idOf(email)
  if (!state.events.some((e) => e.kind === 'visit' && e.who === who && e.at >= today())) record({ kind: 'visit', who })
}

export const sendReport = (report: Pick<Report, 'about' | 'text' | 'page'>) =>
  changeSite({ reports: [{ ...report, id: `report-${Date.now()}`, at: Date.now() }, ...state.reports] })

export function spentThisMonth(events: SiteEvent[]) {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime()
  return events.reduce((sum, e) => (e.kind === 'result' && e.at >= start ? sum + e.costUsd : sum), 0)
}

// Why nothing new can be made right now, if so
export function closedReason({ paused, events, capUsd }: State = state): string | null {
  if (paused) return "Cipher is taking a break, so it can't make anything new right now. You can still open and download what you've made."
  if (spentThisMonth(events) >= capUsd) return "Cipher has used up this month's budget. New results are back next month, and you can still open what you've made."
  return null
}
