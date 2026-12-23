import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Pair } from '../../../electron/formats'
import type { DatasetRun, PairEdits } from '../../../electron/types'
import { useToast } from '../../components/ui'
import { errorMessage } from '../../lib/format'
import { useRuns } from '../../state/runs'
import { draftOf, getEditing, setEditing } from './drafts'

export type Split = 'training' | 'validation'
export type Row = { pair: Pair; split?: Split }

// What's saved, plus the changes still on their way to disk. The screen shows both together, so a change is visible
// at once, and taking it back after a failure is just dropping it.
type Snapshot = { run: DatasetRun; pending: PairEdits[] }
type Store = {
  snapshot: Snapshot
  saving: boolean
  // Rows stay where they were first seen, even when an edit moves a pair from training to validation
  order: Map<string, number>
  splits: Map<string, Split | undefined>
  listeners: Set<() => void>
}

// Open datasets by run id. A store outlives its screen while it still has changes to save, so leaving and coming back
// quickly can't show or save things out of order.
const stores = new Map<string, Store>()

function createStore(run: DatasetRun): Store {
  const rows = rowsOf(run)
  return {
    snapshot: { run, pending: [] },
    saving: false,
    order: new Map(rows.map((row, i) => [row.pair.id, i])),
    splits: new Map(rows.map((row) => [row.pair.id, row.split])),
    listeners: new Set(),
  }
}

function rowsOf(run: DatasetRun): Row[] {
  if (run.kind === 'ai-data') return run.data.pairs.map((pair) => ({ pair }))
  return [...run.data.train.map((pair) => ({ pair, split: 'training' as const })), ...run.data.validation.map((pair) => ({ pair, split: 'validation' as const }))]
}

function currentRows({ snapshot, order, splits }: Store): Row[] {
  let rows = rowsOf(snapshot.run)
  for (const { remove, update, restore } of snapshot.pending) {
    if (remove?.length) {
      const removed = new Set(remove)
      rows = rows.filter((row) => !removed.has(row.pair.id))
    }
    if (update?.length) {
      const updates = new Map(update.map((p) => [p.id, p]))
      rows = rows.map((row) => (updates.has(row.pair.id) ? { ...row, pair: updates.get(row.pair.id)! } : row))
    }
    if (restore?.length) rows = [...rows, ...restore.map((pair) => ({ pair, split: splits.get(pair.id) }))]
  }
  return rows.sort((a, b) => (order.get(a.pair.id) ?? Infinity) - (order.get(b.pair.id) ?? Infinity))
}

// After a failed save, typed text goes back into the editor instead of being lost with the rest
function reopenEdit({ snapshot }: Store) {
  if (getEditing(snapshot.run.id)) return
  const saved = new Map(rowsOf(snapshot.run).map(({ pair }) => [pair.id, pair]))
  const typed = snapshot.pending
    .flatMap((edits) => edits.update ?? [])
    .filter((pair) => saved.has(pair.id) && JSON.stringify(draftOf(pair)) !== JSON.stringify(draftOf(saved.get(pair.id)!)))
    .pop()
  if (typed) setEditing(snapshot.run.id, { id: typed.id, draft: draftOf(typed) })
}

function setSnapshot(store: Store, snapshot: Snapshot) {
  store.snapshot = snapshot
  store.listeners.forEach((listener) => listener())
}

// Changes waiting behind the one being saved go together, so quick clicking doesn't rewrite the file for each click.
// Only plain updates are joined: removing and restoring the same pair must stay two steps.
function nextBatch(pending: PairEdits[]): { edits: PairEdits; count: number } {
  let count = 0
  const updates = new Map<string, Pair>()
  while (count < pending.length && !pending[count].remove && !pending[count].restore) {
    for (const pair of pending[count].update ?? []) updates.set(pair.id, pair)
    count++
  }
  return count ? { edits: { update: [...updates.values()] }, count } : { edits: pending[0], count: 1 }
}

async function save(store: Store, onDone: (countChanged: boolean) => void, onError: (err: unknown) => void) {
  if (store.saving) return
  store.saving = true
  let countChanged = false
  while (store.snapshot.pending.length) {
    const { edits, count } = nextBatch(store.snapshot.pending)
    try {
      const run = await window.cipher.updatePairs(store.snapshot.run.id, edits)
      countChanged ||= !edits.update
      for (const row of rowsOf(run)) store.splits.set(row.pair.id, row.split)
      setSnapshot(store, { run: keepUnchanged(store.snapshot.run, run), pending: store.snapshot.pending.slice(count) })
    } catch (err) {
      reopenEdit(store)
      // Later changes were made on top of this one, so they go too
      setSnapshot(store, { ...store.snapshot, pending: [] })
      onError(err)
    }
  }
  store.saving = false
  if (!store.listeners.size) stores.delete(store.snapshot.run.id)
  onDone(countChanged)
}

// The answer is a fresh copy of everything. Reusing the pairs that are the same keeps search and the list from redoing their work.
function keepUnchanged(before: DatasetRun, after: DatasetRun): DatasetRun {
  const known = new Map(rowsOf(before).map((row) => [row.pair.id, row.pair]))
  const reuse = (pair: Pair) => {
    const old = known.get(pair.id)
    return old && samePair(old, pair) ? old : pair
  }
  if (after.kind === 'ai-data') return { ...after, data: { ...after.data, pairs: after.data.pairs.map(reuse) } }
  return { ...after, data: { ...after.data, train: after.data.train.map(reuse), validation: after.data.validation.map(reuse) } }
}

const samePair = (a: Pair, b: Pair) =>
  a.instruction === b.instruction && a.output === b.output && a.rejected === b.rejected && !a.checked === !b.checked && !a.edited === !b.edited && a.variants.join('\n') === b.variants.join('\n')

export function usePairs(initial: DatasetRun) {
  const { id } = initial
  const toast = useToast()
  const { refresh } = useRuns()
  const [store] = useState(() => stores.get(id) ?? createStore(initial))

  const subscribe = useCallback(
    (listener: () => void) => {
      stores.set(id, store)
      store.listeners.add(listener)
      return () => {
        store.listeners.delete(listener)
        if (!store.listeners.size && !store.saving && stores.get(id) === store) stores.delete(id)
      }
    },
    [id, store]
  )
  const snapshot = useSyncExternalStore(subscribe, () => store.snapshot)
  const rows = useMemo(() => currentRows(store), [store, snapshot])

  // Undo can be pressed after leaving the screen, or after opening it again, so it always looks up the open store
  const latest = useRef({ toast, refresh })
  useEffect(() => {
    latest.current = { toast, refresh }
  })
  const edit = useCallback(
    (edits: PairEdits) => {
      const target = stores.get(id) ?? store
      const present = edits.restore && new Set(currentRows(target).map((row) => row.pair.id))
      const change = present ? { restore: edits.restore?.filter((p) => !present.has(p.id)) } : edits
      setSnapshot(target, { ...target.snapshot, pending: [...target.snapshot.pending, change] })
      void save(
        target,
        (countChanged) => countChanged && void latest.current.refresh(),
        (err) => latest.current.toast(errorMessage(err))
      )
    },
    [id, store]
  )

  return { run: snapshot.run, rows, edit }
}
