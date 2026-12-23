import type { Mode, RunKind } from '../../electron/types'

export const MODES: { id: Mode; label: string; description: string }[] = [
  { id: 'ai-data', label: 'AI training data', description: 'Question and answer pairs, each backed by a quote from the document' },
  { id: 'knowledge-base', label: 'Knowledge base', description: 'Facts with their quotes, concepts, names and open questions, for search or a personal AI' },
  { id: 'student-summary', label: 'Student summary', description: 'Study notes in plain language, with comparisons and common mix-ups' },
  { id: 'academic-research', label: 'Academic research', description: "A paper's question, methods, limits and results, with the sentences that report them" },
  { id: 'analytics', label: 'Analytics', description: 'Metrics, trends and insights, with the key numbers checked against the source' },
]

export const modeLabel = (mode: Mode) => MODES.find((m) => m.id === mode)?.label ?? mode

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
