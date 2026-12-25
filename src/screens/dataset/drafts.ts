import { useSyncExternalStore } from 'react'
import type { Pair } from '../../../electron/formats'

export type Draft = { instruction: string; output: string; variants: string; rejected: string }
export type Editing = { id: string; draft: Draft }

export const draftOf = (p: Pair): Draft => ({ instruction: p.instruction, output: p.output, variants: p.variants.join('\n'), rejected: p.rejected })

// The pair being edited in each dataset, by run id. Kept outside the screen so leaving it doesn't lose what was typed.
const drafts = new Map<string, Editing>()
const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const getEditing = (runId: string) => drafts.get(runId) ?? null

export function setEditing(runId: string, editing: Editing | null) {
  if (editing) drafts.set(runId, editing)
  else drafts.delete(runId)
  listeners.forEach((listener) => listener())
}

export const useEditing = (runId: string) => useSyncExternalStore(subscribe, () => getEditing(runId))
