import { isValidationPair, pairIdentifier, type CombinedResult } from './combine'
import { alpacaRows, datasetTokens, preferenceRows, type Chunk, type Pair, type RemovedPair } from './formats'
import type { DatasetRun, PairEdits } from './types'

// Applies the dataset editor's changes and recounts everything that depends on the pairs. History (what was dropped,
// duplicates removed, models, dates) stays. Returns the same object when nothing changed, so the file isn't rewritten.
export function applyPairEdits(run: DatasetRun, edits: PairEdits): DatasetRun {
  if (run.kind === 'ai-data') {
    const [pairs] = editLists([run.data.pairs], edits, () => 0)
    if (pairs === run.data.pairs) return run
    const stats = {
      ...run.data.stats,
      pairs: pairs.length,
      rows: { ...run.data.stats.rows, ...rowCounts(pairs) },
      approx_dataset_tokens: datasetTokens(pairs),
      removed_pairs: removedPairs(run.data.stats.removed_pairs, run.data.pairs, pairs, run.data.chunks),
    }
    return { ...run, pairs: pairs.length, data: { ...run.data, pairs, stats } }
  }

  // New wording can move a pair between training and validation, because the split comes from a hash of the question
  const [train, validation] = editLists([run.data.train, run.data.validation], edits, (p) => (isValidationPair(p) ? 1 : 0))
  if (train === run.data.train && validation === run.data.validation) return run
  const pairs = [...train, ...validation]
  const stats: CombinedResult['stats'] = {
    ...run.data.stats,
    sources: sourceCounts(run.data.stats.sources, pairs),
    pairs: pairs.length,
    train: train.length,
    validation: validation.length,
    rows: { ...run.data.stats.rows, ...rowCounts(pairs) },
    approx_tokens: datasetTokens(pairs),
    removed_pairs: removedPairs(run.data.stats.removed_pairs, [...run.data.train, ...run.data.validation], pairs, run.data.chunks),
  }
  return { ...run, pairs: pairs.length, data: { ...run.data, train, validation, stats } }
}

// Edits one or more lists of pairs; listFor says which list a changed or restored pair belongs in.
// A list without changes comes back as the same array.
function editLists(lists: Pair[][], { remove = [], update = [], restore = [] }: PairEdits, listFor: (pair: Pair) => number): Pair[][] {
  const removed = new Set(remove)
  const updates = new Map(update.map((p) => [p.id, cleanPair(p)]))
  const moved: Pair[] = []

  const edited = lists.map((list, i) => {
    const next = list.flatMap((pair) => {
      if (removed.has(pair.id)) return []
      const changed = updates.get(pair.id)
      if (!changed || samePair(changed, pair)) return [pair]
      if (changed.instruction === pair.instruction || listFor(changed) === i) return [changed]
      moved.push(changed)
      return []
    })
    return next.length === list.length && next.every((pair, n) => pair === list[n]) ? list : next
  })

  const present = new Set([...edited.flat(), ...moved].map((p) => p.id))
  for (const pair of restore) {
    if (present.has(pair.id)) continue
    present.add(pair.id)
    moved.push(cleanPair(pair))
  }
  for (const pair of moved) {
    const i = listFor(pair)
    edited[i] = insertInOrder(edited[i], pair)
  }
  return edited
}

// Puts a pair after the last one from the same source and the same or an earlier chunk
function insertInOrder(pairs: Pair[], pair: Pair): Pair[] {
  let at = -1
  pairs.forEach((p, i) => {
    if (p.source === pair.source && p.chunk <= pair.chunk) at = i + 1
  })
  // It comes first in its source, or is the only one left from it
  if (at < 0) at = pairs.findIndex((p) => p.source === pair.source)
  if (at < 0) at = pairs.length
  return [...pairs.slice(0, at), pair, ...pairs.slice(at)]
}

function cleanPair(p: Pair): Pair {
  const instruction = p.instruction.trim()
  const output = p.output.trim()
  if (!instruction || !output) throw new Error('A pair needs both a question and an answer.')
  // An empty rewording would become a training row without a question
  const variants = p.variants.map((v) => v.trim()).filter(Boolean)
  const { edited, checked, ...rest } = p
  return { ...rest, instruction, output, variants, ...(edited && { edited }), ...(checked && { checked }) }
}

const fields = (p: Pair) => JSON.stringify([p.source, p.chunk, p.instruction, p.output, p.quote, p.variants, p.rejected, !!p.edited, !!p.checked])
const samePair = (a: Pair, b: Pair) => fields(a) === fields(b)

// Remembers the questions that disappeared, deleted or reworded, and forgets the ones that are back
function removedPairs(known: RemovedPair[] = [], before: Pair[], after: Pair[], chunks: Chunk[]): RemovedPair[] | undefined {
  const wording = (pairs: Pair[]) => new Map(pairs.map((p) => [p.id, p.instruction]))
  const [old, current] = [wording(before), wording(after)]
  const lost = before.filter((p) => current.get(p.id) !== p.instruction)
  const gained = after.filter((p) => old.get(p.id) !== p.instruction)
  if (!lost.length && !gained.length) return known.length ? known : undefined

  const identify = pairIdentifier(chunks)
  // Another pair can still ask a question that disappeared, so everything in the same chunks is looked at
  const touched = new Set([...lost, ...gained].map((p) => p.chunk))
  const present = new Set(after.filter((p) => touched.has(p.chunk)).map((p) => JSON.stringify(identify(p))))
  const removed = new Map([...known, ...lost.map(identify)].map(({ source, chunk, passage, question }) => {
    const key = { source, chunk, passage, question }
    return [JSON.stringify(key), key]
  }))
  const list = [...removed].filter(([key]) => !present.has(key)).map(([, pair]) => pair)
  return list.length ? list : undefined
}

const rowCounts = (pairs: Pair[]) => ({ training: alpacaRows(pairs).length, preferences: preferenceRows(pairs).length })

// Sources keep their order; ones without any pairs left are dropped, and come back when a pair is restored
function sourceCounts(before: { source: string }[], pairs: Pair[]): { source: string; pairs: number }[] {
  const counts = new Map(before.map(({ source }) => [source, 0]))
  for (const p of pairs) counts.set(p.source, (counts.get(p.source) ?? 0) + 1)
  return [...counts].filter(([, count]) => count > 0).map(([source, count]) => ({ source, pairs: count }))
}
