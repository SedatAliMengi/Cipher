// Turns the list of events into the numbers on the admin page. The real site can feed it the same events from its database.
import type { DocumentMode } from '../../electron/types'
import type { Report, SiteEvent } from '../demo/site'

const midnight = (at: number) => new Date(at).setHours(0, 0, 0, 0)
// By date and not by 24 hours, so the change to summer time doesn't skip a day
export function lastDays(count: number): number[] {
  const now = new Date()
  return Array.from({ length: count }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - (count - 1 - i)).getTime())
}

const most = <T extends string>(items: T[]): [T, number][] => {
  const counts = new Map<T, number>()
  for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])
}

export function statsOf(all: SiteEvent[], count: number) {
  const starts = lastDays(count)
  const events = all.filter((e) => e.at >= starts[0])
  const days = starts.map((start) => ({ start, views: 0, results: 0, people: 0 }))
  const dayOf = new Map(days.map((day) => [day.start, day]))
  const visits = new Map<string, Set<number>>()
  const kinds: DocumentMode[] = []
  const pages: string[] = []
  let failed = 0
  let good = 0
  let rated = 0
  let costUsd = 0

  for (const e of events) {
    const day = dayOf.get(midnight(e.at))
    if (!day) continue
    if (e.kind === 'view') {
      day.views++
      pages.push(e.page)
    } else if (e.kind === 'visit') {
      day.people++
      visits.set(e.who, (visits.get(e.who) ?? new Set()).add(day.start))
    } else if (e.kind === 'result') {
      day.results++
      kinds.push(e.mode)
      costUsd += e.costUsd
    } else if (e.kind === 'failed') failed++
    else {
      rated++
      if (e.good) good++
    }
  }
  return {
    days,
    views: pages.length,
    people: visits.size,
    // On two different days or more
    cameBack: [...visits.values()].filter((on) => on.size > 1).length,
    results: kinds.length,
    failed,
    good,
    rated,
    costUsd,
    kinds: most(kinds),
    pages: most(pages),
  }
}

// --- Example numbers ----------------------------------------------------------------

const PAGES = ['/', '/', '/', '/new', '/new', '/result', '/result', '/library', '/usage', '/privacy']
const KINDS: DocumentMode[] = ['flashcards', 'flashcards', 'flashcards', 'quiz', 'quiz', 'student-summary', 'student-summary', 'student-summary', 'plain-text', 'knowledge-base', 'academic-research', 'analytics']

// The same made-up month every time, growing a little
export function exampleEvents(): SiteEvent[] {
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const pick = <T,>(items: T[]) => items[Math.floor(random() * items.length)]
  const now = Date.now()
  const events: SiteEvent[] = []
  lastDays(30).forEach((start, i) => {
    const at = () => start + (8 + random() * 14) * 3_600_000
    const crowd = 1 + i / 12 + random() * 2
    for (let n = 0; n < crowd * 5; n++) events.push({ at: at(), kind: 'view', page: pick(PAGES) })
    const here = new Set(Array.from({ length: Math.round(crowd) }, () => Math.floor(random() ** 1.6 * (6 + i * 0.7))))
    for (const person of here) {
      const who = `example-${person}`
      events.push({ at: at(), kind: 'visit', who })
      for (let n = random() * 3; n > 0.6; n--) {
        const mode = pick(KINDS)
        if (random() < 0.04) events.push({ at: at(), kind: 'failed', who, mode })
        else events.push({ at: at(), kind: 'result', who, mode, costUsd: mode === 'plain-text' ? 0 : 0.004 + random() * 0.012 })
        if (random() < 0.3) events.push({ at: at(), kind: 'rating', mode, good: random() < 0.82 })
      }
    }
  })
  return events.filter((e) => e.at <= now).sort((a, b) => a.at - b.at)
}

export const exampleReports = (): Report[] => [
  { id: 'example-1', at: Date.now() - 3 * 3_600_000, about: 'wrong', text: 'Two of the quiz questions ask about the same thing.', page: '/result' },
  { id: 'example-2', at: Date.now() - 29 * 3_600_000, about: 'idea', text: 'Can I print the flashcards on both sides?', page: '/library' },
  { id: 'example-3', at: Date.now() - 52 * 3_600_000, about: 'broken', text: 'My scanned PDF stopped halfway.', page: '/new' },
]
