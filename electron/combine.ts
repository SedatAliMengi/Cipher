import { createHash } from 'crypto'
import fs from 'fs'
import path from 'path'
import JSZip from 'jszip'
import type { AiDataResult } from './aiData'
import { isDataKind, isPairType } from './dataKinds'
import { quoteFound } from './evidence'
import {
  alpacaRows,
  chatRows,
  conversationRows,
  datasetCard,
  datasetTokens,
  jsonl,
  kindFiles,
  normalizeText,
  preferenceRows,
  type Chunk,
  type Conversation,
  type DatasetConfig,
  type Message,
  type Pair,
  type RemovedPair,
} from './formats'
import type { DatasetRun, FileNote } from './types'

export type CombinedStats = {
  files: number
  sources: { source: string; pairs: number }[]
  pairs: number
  duplicates_removed: number
  train: number
  validation: number
  rows: { training: number; preferences: number; conversations: number }
  approx_tokens: number
  languages: string[]
  models: string[]
  // True when every source was double-checked by a second Claude pass
  reviewed: boolean
  created_at: string
  skipped_files: FileNote[]
  // Files that were processed but have gaps (e.g. some chunks failed)
  partial_files: FileNote[]
  // Pairs deleted or reworded in the editor; left out again when datasets are combined
  removed_pairs?: RemovedPair[]
}
export type CombinedResult = {
  train: Pair[]
  validation: Pair[]
  conversations: { train: Conversation[]; validation: Conversation[] }
  chunks: Chunk[]
  stats: CombinedStats
}

type DatasetParts = {
  pairs: Pair[]
  chunks: Chunk[]
  conversations: Conversation[]
  languages: string[]
  models: string[]
  reviewed: boolean
  partial: FileNote[]
  removed: RemovedPair[]
}

const VALIDATION_PERCENT = 10

// One saved ZIP as a dataset of its own
export async function importDataset(filePath: string): Promise<CombinedResult> {
  const { createdAt, ...part } = await readDataset(filePath)
  if (!part.pairs.length) throw new Error('there are no question and answer pairs inside')
  const result = merge([part], [])
  // It was made when the ZIP says, not when it was imported
  return createdAt ? { ...result, stats: { ...result.stats, created_at: createdAt } } : result
}

// Merges datasets from the library: single documents, earlier combinations and imported ZIPs alike
export function combineRuns(runs: DatasetRun[]): CombinedResult {
  return merge(runs.map((run) => (run.kind === 'ai-data' ? aiDataParts(run.data) : combinedParts(run.data))), [])
}

// Merges datasets made in this run (a batch of documents) without saving them first
export function combineResults(results: AiDataResult[], skipped: FileNote[]): CombinedResult {
  return merge(results.map(aiDataParts), skipped)
}

function aiDataParts(r: AiDataResult): DatasetParts {
  return {
    pairs: r.pairs,
    chunks: r.chunks,
    conversations: r.conversations,
    languages: r.overview.language ? [r.overview.language] : [],
    models: [r.stats.model],
    reviewed: r.stats.options.review,
    partial: r.warning ? [{ file: r.stats.source, reason: r.warning }] : [],
    removed: r.stats.removed_pairs ?? [],
  }
}

function combinedParts(r: CombinedResult): DatasetParts {
  return {
    pairs: [...r.train, ...r.validation],
    chunks: r.chunks,
    conversations: [...r.conversations.train, ...r.conversations.validation],
    languages: r.stats.languages,
    models: r.stats.models,
    reviewed: r.stats.reviewed,
    partial: r.stats.partial_files,
    removed: r.stats.removed_pairs ?? [],
  }
}

function merge(parts: DatasetParts[], skipped: FileNote[]): CombinedResult {
  const { pairs, copies, removed } = mergeCopies(parts)
  const unique = withUniqueIds(dedupePairs(pairs))
  // Split whole pairs (never single phrasings), so a reworded question can't leak from training into validation
  const train = unique.filter((p) => !isValidationPair(p))
  const validation = unique.filter(isValidationPair)

  const conversations = dedupe(
    parts.flatMap((p) => p.conversations),
    (c) => normalizeText(c.messages.map((m) => m.content).join(' '))
  )
  const conversationSplit = {
    train: conversations.filter((c) => !isValidation(normalizeText(c.messages.map((m) => m.content).join(' ')))),
    validation: conversations.filter((c) => isValidation(normalizeText(c.messages.map((m) => m.content).join(' ')))),
  }

  const sources = new Map<string, number>()
  for (const p of unique) sources.set(p.source, (sources.get(p.source) ?? 0) + 1)

  return {
    train,
    validation,
    conversations: conversationSplit,
    chunks: dedupe(parts.flatMap((p) => p.chunks), (c) => normalizeText(c.text)),
    stats: {
      files: parts.length,
      sources: [...sources].map(([source, count]) => ({ source, pairs: count })),
      pairs: unique.length,
      duplicates_removed: copies + pairs.length - unique.length,
      train: train.length,
      validation: validation.length,
      rows: {
        training: alpacaRows(unique).length,
        preferences: preferenceRows(unique).length,
        conversations: conversations.length,
      },
      approx_tokens: datasetTokens(unique),
      languages: [...new Set(parts.flatMap((p) => p.languages))],
      models: [...new Set(parts.flatMap((p) => p.models))],
      reviewed: parts.every((p) => p.reviewed),
      created_at: new Date().toISOString(),
      skipped_files: skipped,
      partial_files: parts.flatMap((p) => p.partial),
      ...(removed.length && { removed_pairs: removed }),
    },
  }
}

async function readDataset(filePath: string): Promise<DatasetParts & { createdAt?: string }> {
  const zip = await JSZip.loadAsync(await fs.promises.readFile(filePath)).catch(() => {
    throw new Error('not a valid ZIP file')
  })
  // ZIPs made before source tracking have no source field, so fall back to the ZIP's name
  const fallbackSource = path.basename(filePath, path.extname(filePath))
  const read = async (...names: string[]) => {
    const rows: Record<string, unknown>[] = []
    for (const name of names) {
      const file = zip.file(name)
      if (file) for (const row of parseJsonl(await file.async('string'), name)) rows.push(row)
    }
    return rows
  }
  const has = (...names: string[]) => names.some((name) => zip.file(name))

  // pairs.jsonl holds the full records; older ZIPs only have Alpaca rows, where extra phrasings are skipped
  let pairs: Pair[]
  if (has('pairs.jsonl')) pairs = (await read('pairs.jsonl')).map((row, i) => toPair(row, fallbackSource, i))
  else if (has('alpaca.jsonl', 'alpaca/train.jsonl', 'alpaca/validation.jsonl')) {
    const rows = await read('alpaca.jsonl', 'alpaca/train.jsonl', 'alpaca/validation.jsonl')
    pairs = rows.filter((row) => !Number(row.variant)).map((row, i) => toPair(row, fallbackSource, i))
  } else throw new Error('no training data inside — not a "Convert to AI Data" ZIP')

  const conversations = (await read('conversations.jsonl', 'conversations/train.jsonl', 'conversations/validation.jsonl'))
    .map((row) => toConversation(row, fallbackSource))
    .filter((c): c is Conversation => c !== null)

  const chunks = (await read('chunks.jsonl')).map((row): Chunk => {
    const text = str(row.text)
    return {
      source: str(row.source) || fallbackSource,
      chunk: num(row.chunk ?? row.id),
      context: str(row.context),
      text,
      search_text: str(row.search_text) || text,
      approx_tokens: num(row.approx_tokens),
    }
  })

  const statsFile = zip.file('stats.json')
  const stats = statsFile ? parseStats(await statsFile.async('string')) : {}
  const list = (single: unknown, many: unknown) => [...(Array.isArray(many) ? many : []), single].filter((v): v is string => typeof v === 'string' && v !== '')

  return {
    pairs: pairs.filter((p) => p.instruction && p.output),
    chunks,
    conversations,
    languages: list(stats.language, stats.languages),
    models: list(stats.model, stats.models),
    reviewed: (stats.options as { review?: boolean } | undefined)?.review === true || stats.reviewed === true,
    partial: Array.isArray(stats.partial_files) ? stats.partial_files.filter((n): n is FileNote => typeof n?.file === 'string' && typeof n?.reason === 'string') : [],
    removed: Array.isArray(stats.removed_pairs) ? stats.removed_pairs.filter(isRemovedPair) : [],
    createdAt: Number.isNaN(Date.parse(str(stats.created_at))) ? undefined : str(stats.created_at),
  }
}

function toPair(row: Record<string, unknown>, fallbackSource: string, index: number): Pair {
  const source = str(row.source) || fallbackSource
  const chunk = num(row.chunk)
  return {
    id: str(row.id) || str(row.pair_id) || `${source}#${chunk}.${index + 1}`,
    source,
    chunk,
    instruction: str(row.instruction).trim(),
    output: str(row.output).trim(),
    quote: str(row.quote),
    variants: Array.isArray(row.variants) ? row.variants.filter((v): v is string => typeof v === 'string' && v.trim() !== '') : [],
    rejected: str(row.rejected),
    ...(isDataKind(row.kind) && { kind: row.kind }),
    ...(isPairType(row.type) && { type: row.type }),
    ...(row.edited === true && { edited: true }),
    ...(row.checked === true && { checked: true }),
  }
}

function toConversation(row: Record<string, unknown>, fallbackSource: string): Conversation | null {
  if (!Array.isArray(row.messages)) return null
  const messages = row.messages.filter(
    (m): m is Message => !!m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string'
  )
  return messages.length >= 2 ? { source: str(row.source) || fallbackSource, chunk: num(row.chunk), messages } : null
}

const str = (value: unknown) => (typeof value === 'string' ? value : '')
const num = (value: unknown) => Number(value) || 0

function parseJsonl(content: string, name: string): Record<string, unknown>[] {
  return content.split('\n').flatMap((line, i) => {
    if (!line.trim()) return []
    try {
      const row: unknown = JSON.parse(line)
      if (row && typeof row === 'object') return [row as Record<string, unknown>]
    } catch {
      // reported below
    }
    throw new Error(`line ${i + 1} of ${name} is damaged`)
  })
}

// stats.json only adds details such as the language, so a damaged one doesn't stop the import
function parseStats(content: string): Record<string, unknown> {
  try {
    return (JSON.parse(content) as Record<string, unknown> | null) ?? {}
  } catch {
    return {}
  }
}

function pairKey(p: Pair): string {
  return `${normalizeText(p.instruction)}\n${normalizeText(p.output)}`
}

// How much a person did to a pair: an edit counts for more than a check
const rank = (p: Pair) => (p.edited ? 2 : 0) + (p.checked ? 1 : 0)

// The same question about the same passage in two datasets means one is a copy of the other, perhaps with corrected answers.
// Only one version stays: the edited one, then the checked one, then the one from the later dataset.
// Pairs that were deleted in any of the datasets are left out.
function mergeCopies(parts: DatasetParts[]): { pairs: Pair[]; copies: number; removed: RemovedPair[] } {
  const keys = parts.map((part) => part.pairs.map(pairIdentifier(part.chunks)))
  // Old ZIPs have no passages; their pairs are matched with the first passage known for that place
  const passages = new Map<string, string>()
  for (const key of [...keys, ...parts.map((part) => part.removed)].flat()) {
    if (key.passage && key.passage !== 'unclear' && !passages.has(place(key))) passages.set(place(key), key.passage)
  }
  const keyText = (key: RemovedPair) => JSON.stringify([key.source, key.chunk, key.passage || (passages.get(place(key)) ?? ''), key.question])
  const removed = dedupe(parts.flatMap((part) => part.removed), keyText)
  const gone = new Set(removed.map(keyText))

  const kept = new Map<string, Pair[]>()
  let total = 0
  parts.forEach((part, i) => {
    // Pairs are only compared between datasets, so a dataset never loses pairs of its own
    const own = new Map<string, Pair[]>()
    part.pairs.forEach((pair, n) => {
      const key = keyText(keys[i][n])
      if (gone.has(key)) return
      total++
      own.set(key, [...(own.get(key) ?? []), pair])
    })
    for (const [key, pairs] of own) {
      const best = (list: Pair[]) => Math.max(...list.map(rank))
      const other = kept.get(key)
      if (!other || best(pairs) >= best(other)) kept.set(key, pairs)
    }
  })
  const pairs = [...kept.values()].flat()
  return { pairs, copies: total - pairs.length, removed }
}

const place = (p: { source: string; chunk: number }) => `${p.chunk} ${p.source}`
const fingerprint = (text: string) => createHash('sha256').update(normalizeText(text)).digest('hex').slice(0, 16)

// Identifies pairs by their passage and question. The passage's text counts too, because two documents can both be called report.pdf.
export function pairIdentifier(chunks: Chunk[]): (pair: Pair) => RemovedPair {
  const byPlace = new Map<string, Chunk[]>()
  for (const chunk of chunks) byPlace.set(place(chunk), [...(byPlace.get(place(chunk)) ?? []), chunk])
  const fingerprints = new Map<Chunk, string>()

  return (pair) => {
    const candidates = byPlace.get(place(pair)) ?? []
    const chunk = candidates.length > 1 ? candidates.find((c) => quoteFound(pair.quote, c.text)) : candidates[0]
    if (chunk && !fingerprints.has(chunk)) fingerprints.set(chunk, fingerprint(chunk.text))
    // When it could belong to either of two documents, it isn't matched with one of them: keeping a copy beats losing a pair
    const passage = chunk ? fingerprints.get(chunk)! : candidates.length ? 'unclear' : ''
    return { source: pair.source, chunk: pair.chunk, passage, question: fingerprint(pair.instruction) }
  }
}

function isRemovedPair(value: unknown): value is RemovedPair {
  const key = value as Partial<RemovedPair> | null
  return typeof key?.source === 'string' && typeof key.chunk === 'number' && typeof key.passage === 'string' && typeof key.question === 'string'
}

// Keeps one of each set of identical pairs: the one a person edited or checked if there is one, otherwise the first
function dedupePairs(pairs: Pair[]): Pair[] {
  const best = new Map<string, number>()
  pairs.forEach((p, i) => {
    const kept = best.get(pairKey(p))
    if (kept === undefined || rank(p) > rank(pairs[kept])) best.set(pairKey(p), i)
  })
  const keep = new Set(best.values())
  return pairs.filter((_, i) => keep.has(i))
}

// Two documents called report.pdf give their pairs the same ids, but the editor needs to tell every pair apart
function withUniqueIds(pairs: Pair[]): Pair[] {
  const used = new Set<string>()
  return pairs.map((p) => {
    let id = p.id
    for (let n = 2; used.has(id); n++) id = `${p.id} (${n})`
    used.add(id)
    return id === p.id ? p : { ...p, id }
  })
}

function dedupe<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>()
  return items.filter((item) => {
    const k = key(item)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

// Split by a hash of the text (not randomly), so an item stays in the same split when more datasets are added later
function isValidation(key: string): boolean {
  return fnv1a(key) % 100 < VALIDATION_PERCENT
}

// Only the question decides, so the same question with another answer can't end up on both sides
export const isValidationPair = (p: Pair) => isValidation(normalizeText(p.instruction))

function fnv1a(text: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

export function combinedFiles(result: CombinedResult): Record<string, string> {
  const { train, validation, conversations, chunks, stats } = result
  const files: Record<string, string> = { 'pairs.jsonl': jsonl([...train, ...validation]) }
  const configs: DatasetConfig[] = []

  // Writes <name>/train.jsonl and <name>/validation.jsonl; the card only lists the validation split when it has rows
  const addSplit = (name: string, trainRows: unknown[], validationRows: unknown[], folder = name) => {
    files[`${folder}/train.jsonl`] = jsonl(trainRows)
    files[`${folder}/validation.jsonl`] = jsonl(validationRows)
    configs.push({
      name,
      train: `${folder}/train.jsonl`,
      ...(validationRows.length ? { validation: `${folder}/validation.jsonl` } : {}),
      rows: trainRows.length + validationRows.length,
    })
  }

  addSplit('alpaca', alpacaRows(train), alpacaRows(validation))
  addSplit('chat', chatRows(train), chatRows(validation))
  const preferences = { train: preferenceRows(train), validation: preferenceRows(validation) }
  if (preferences.train.length + preferences.validation.length) addSplit('preferences', preferences.train, preferences.validation)
  if (conversations.train.length + conversations.validation.length) {
    addSplit('conversations', conversationRows(conversations.train), conversationRows(conversations.validation))
  }

  // Each kind of content by itself, with the same split as the rest
  for (const { kind, name } of kindFiles([...train, ...validation])) {
    const rows = (pairs: Pair[]) => chatRows(pairs.filter((p) => p.kind === kind))
    addSplit(name, rows(train), rows(validation), `by-kind/${kind}`)
  }

  files['chunks.jsonl'] = jsonl(chunks)
  configs.push({ name: 'chunks', train: 'chunks.jsonl', rows: chunks.length })
  configs.push({ name: 'pairs', train: 'pairs.jsonl', rows: stats.pairs })
  files['stats.json'] = JSON.stringify(stats, null, 2)

  const names = stats.sources.map((s) => s.source)
  files['README.md'] = datasetCard({
    title: stats.sources.length === 1 ? `${names[0]} dataset` : `Combined dataset from ${stats.sources.length} documents`,
    summary: `Question–answer training data generated from ${names.join(', ')}.`,
    languages: stats.languages,
    sources: stats.sources,
    models: stats.models.length ? stats.models : ['unknown model'],
    createdAt: stats.created_at,
    reviewed: stats.reviewed,
    configs,
    pairs: [...train, ...validation],
  })
  return files
}
