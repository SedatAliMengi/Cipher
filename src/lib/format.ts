import type { Mode, RunKind } from '../../electron/types'

// AI training data is on the shelf (December 2026): it isn't offered for new jobs, but saved datasets still open.
// Turning this back on brings it back to the New screen and the sidebar.
export const TRAINING_DATA = false as boolean

// `ink` is the mode's highlighter: --ink-<name> in tokens.css
export type ModeInfo = { id: Mode; label: string; description: string; ink: string }

const ALL_MODES: ModeInfo[] = [
  { id: 'student-summary', label: 'Simple summary', description: 'The whole document in everyday words', ink: 'summary' },
  { id: 'flashcards', label: 'Flashcards', description: 'Questions on one side, answers on the other. Opens in Anki too', ink: 'flashcards' },
  { id: 'quiz', label: 'Quiz', description: 'Test yourself, or print it for others', ink: 'quiz' },
  { id: 'academic-research', label: 'In-depth explanation', description: 'The subject at university level. For a research paper, also its method and results', ink: 'academic' },
  { id: 'knowledge-base', label: 'Key facts', description: 'Facts with their quotes, terms, names and open questions, to look things up', ink: 'knowledge' },
  { id: 'analytics', label: 'Numbers', description: 'The figures that matter in a report, and what they mean', ink: 'analytics' },
  { id: 'plain-text', label: 'Clean text', description: 'Just the text of the file, tidied up. Free for most files', ink: 'text' },
  { id: 'ai-data', label: 'AI training data', description: 'Questions and answers, each backed by a quote from the document', ink: 'training' },
]

// What new jobs can make
export const MODES = ALL_MODES.filter((m) => m.id !== 'ai-data' || TRAINING_DATA)

export const modeInfo = (mode: Mode): ModeInfo => ALL_MODES.find((m) => m.id === mode) ?? { id: mode, label: mode, description: '', ink: 'summary' }
export const modeLabel = (mode: Mode) => modeInfo(mode).label
// For style={{ '--ink': modeInk(mode) }}
export const modeInk = (mode: Mode) => `var(--ink-${modeInfo(mode).ink})`

export const isDatasetKind = (kind: RunKind) => kind === 'ai-data' || kind === 'combined'

// Errors from the main process arrive as "Error invoking remote method '…': Error: <message>"
export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : 'Something went wrong.'
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

export function formatCost(usd: number): string {
  if (usd === 0) return '$0'
  return usd < 0.01 ? 'under $0.01' : `$${usd.toFixed(2)}`
}

export function formatDate(iso: string): string {
  const date = new Date(iso)
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000)
  if (days === 0) return `Today, ${time}`
  if (days === 1) return `Yesterday, ${time}`
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
