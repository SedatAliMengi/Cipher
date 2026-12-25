import type { Definition, QuizQuestion } from '../../../electron/types'

// Every mode describes its result as sections of blocks, so the page and "Copy text" can't drift apart
export type Metric = { metric: string; value: string; change: string; context: string }
// A statement with the sentence from the document that proves it
export type Fact = { text: string; quote: string }
export type Dataset = { label: string; values: string[] }

export type Block =
  // `aside` steps out of the text, like a comparison with something familiar
  | { type: 'prose'; text: string; large?: boolean; aside?: boolean }
  | { type: 'list'; items: string[]; style?: 'ruled' | 'questions' | 'columns' }
  | { type: 'facts'; items: Fact[] }
  | { type: 'glossary'; items: Definition[] }
  | { type: 'details'; rows: [string, string][] }
  | { type: 'references'; items: string[] }
  | { type: 'metrics'; rows: Metric[] }
  | { type: 'datasets'; sets: Dataset[] }
  // Questions only; the answers come in an 'answers' block after them
  | { type: 'quiz'; items: QuizQuestion[] }
  | { type: 'answers'; items: QuizQuestion[] }

export type Doc = {
  title: string
  lead: string
  level?: string
  sections: { heading: string; block: Block }[]
}

// Old or imported results can miss fields or hold other types, so everything is read through these
export function text(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number') return String(value)
  if (value && typeof value === 'object') return Object.values(value).map(text).filter(Boolean).join(': ')
  return ''
}

export const list = (value: unknown): string[] => (Array.isArray(value) ? value : [value]).map(text).filter(Boolean)

export const rows = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter((v) => v && typeof v === 'object') : [])

export const definitions = (value: unknown): Definition[] =>
  rows(value)
    .map((v) => ({ term: text(v.term), definition: text(v.definition) }))
    .filter((d) => d.term || d.definition)

// Results saved before quotes were added hold plain texts
export const facts = (value: unknown, name: string): Fact[] =>
  (Array.isArray(value) ? value : [])
    .map((v) => (v && typeof v === 'object' ? { text: text(v[name]), quote: text(v.quote) } : { text: text(v), quote: '' }))
    .filter((f) => f.text)

export const paragraphs = (value: string) => value.split(/\n+/).filter((p) => p.trim())

function isEmpty(block: Block): boolean {
  if (block.type === 'prose') return !block.text
  if (block.type === 'datasets') return !block.sets.length
  if (block.type === 'details' || block.type === 'metrics') return !block.rows.length
  return !block.items.length
}

// Empty sections are left out
export function doc(parts: { title?: string; lead?: string; level?: string }, sections: [string, Block][]): Doc {
  return {
    title: parts.title ?? '',
    lead: parts.lead ?? '',
    level: parts.level,
    sections: sections.filter(([, block]) => !isEmpty(block)).map(([heading, block]) => ({ heading, block })),
  }
}
