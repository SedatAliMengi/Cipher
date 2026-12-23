import fs from 'fs'
import { CHUNK_CHARS, chunkText, OVERVIEW_CHARS } from './aiData'
import { inspectFile } from './extract'
import { runPool } from './jobs'
import { splitDocument } from './modes'
import { maxPairs } from './recipes'
import type { DocumentMode, Estimate, Mode, ProcessOptions, SourceRef } from './types'
import { costOf, type Tokens } from './usage'

// What a run would cost, worked out on this computer without calling Claude or downloading links.
// The token numbers below were chosen to match what real runs on Claude Haiku 4.5 cost. Newer models count the same text
// as more tokens and think before they answer, so theirs are multiplied to match real runs as well.
const MORE_TOKENS: Record<string, Tokens> = { 'claude-haiku-5-5': { input: 1.3, output: 2.6 } }

type FileRef = Extract<SourceRef, { kind: 'file' }>
// The lengths (in characters) of the pieces each kind of run would send. Kept instead of the text, to save memory.
type Measured = { chunks: number[]; parts: number[]; charsPerToken: number; pages: number; needsClaude: boolean }

const READ_CONCURRENCY = 4
// With more files than this, a spread of them is read and the total is scaled up
const MAX_FILES_READ = 40

// Reading one page or image with Claude: about $0.005
const PAGE: Tokens = { input: 2000, output: 600 }
// The text a scanned page or image is assumed to hold, since that can't be known before Claude reads it
const SCANNED_PAGE_CHARS = 2000

// AI data: what every chunk costs, and every pair in it. With 6 pairs, a full chunk is about $0.0075,
// plus about 70% with extras and 40% more with the review.
const CHUNK: Tokens = { input: 1000, output: 60 }
const PAIR_OUTPUT = 140
const EXTRAS = { pairOutput: 130, output: 320 }
const REVIEW: Tokens = { input: 550, output: 20 }
// A pair is sent to the review and gets a verdict
const REVIEWED_PAIR: Tokens = { input: 130, output: 60 }
const OVERVIEW: Tokens = { input: 350, output: 130 }

// Document modes: the instructions with their schema, and how long a full result is
const MODE_PROMPT = 1000
const RESULT_TOKENS: Record<DocumentMode, number> = { 'knowledge-base': 3200, 'student-summary': 1100, 'academic-research': 3600, analytics: 2300 }

export async function estimateCost({ model, sources, mode, options }: { model: string; sources: SourceRef[]; mode: Mode; options: ProcessOptions }): Promise<Estimate> {
  if (costOf(model, []) === null) return { costUsd: null, notes: [`Cipher doesn't know the price of ${model}.`] }

  const files = sources.filter((s): s is FileRef => s.kind === 'file')
  const sample = spread(files, MAX_FILES_READ)
  const measured = await runPool(sample, READ_CONCURRENCY, (file) => measure(file.path).catch(() => null))
  const readable = measured.filter((m) => m !== null)
  const unreadable = sample.filter((_, i) => !measured[i])

  const notes: string[] = []
  const links = sources.length - files.length
  if (links) notes.push(`${links === 1 ? "The link isn't" : `The ${links} links aren't`} included, because the cost is only known after downloading.`)
  if (unreadable.length === 1) notes.push(`${unreadable[0].name} isn't included, because it couldn't be read.`)
  else if (unreadable.length) notes.push(`${unreadable.length} files aren't included, because they couldn't be read.`)
  if (sample.length < files.length) notes.push(`Based on ${sample.length} of the ${files.length} files.`)
  if (readable.some((m) => m.needsClaude)) notes.push('Images and scanned pages are a rough guess, because their text is only known after Claude reads them.')
  if (!readable.length) return { costUsd: null, notes }

  const more = MORE_TOKENS[model.replace(/-\d{8}$/, '')] ?? { input: 1, output: 1 }
  const requests = readable.flatMap((m) => fileRequests(m, mode, options)).map((r) => ({ input: r.input * more.input, output: r.output * more.output }))
  const cost = costOf(model, requests) as number
  return { costUsd: cost * (files.length / sample.length), notes }
}

// Pages are counted one by one here. They are sent ten at a time, but that costs the same.
function fileRequests(file: Measured, mode: Mode, options: ProcessOptions): Tokens[] {
  const pagesRead = file.needsClaude || options.readVisuals ? file.pages : 0
  return [...Array<Tokens>(pagesRead).fill(PAGE), ...(mode === 'ai-data' ? aiDataRequests(file, options) : modeRequests(file, mode))]
}

// One request for the overview, then one or two per chunk. Answers get shorter with the passage they are based on.
function aiDataRequests({ chunks, charsPerToken }: Measured, { review, extras, thorough }: ProcessOptions): Tokens[] {
  const wordiness = 4 / charsPerToken
  const textLength = chunks.reduce((total, chars) => total + chars, 0)
  return [
    { input: OVERVIEW.input + Math.min(textLength, OVERVIEW_CHARS) / charsPerToken, output: OVERVIEW.output },
    ...chunks.flatMap((chars) => {
      const passage = chars / charsPerToken
      const pairs = maxPairs(chars, CHUNK_CHARS, thorough)
      const perPair = PAIR_OUTPUT + (extras ? EXTRAS.pairOutput : 0)
      const writing = { input: CHUNK.input + passage, output: (CHUNK.output + pairs * perPair + (extras ? EXTRAS.output : 0)) * wordiness }
      const checking = { input: REVIEW.input + passage + pairs * REVIEWED_PAIR.input * wordiness, output: REVIEW.output + pairs * REVIEWED_PAIR.output }
      return review ? [writing, checking] : [writing]
    }),
  ]
}

// One request per part, and one that puts the parts together
function modeRequests({ parts, charsPerToken }: Measured, mode: DocumentMode): Tokens[] {
  const full = RESULT_TOKENS[mode] * (4 / charsPerToken)
  const requests = parts.map((chars) => ({ input: MODE_PROMPT + chars / charsPerToken, output: Math.min(full, 800 + (1.5 * chars) / charsPerToken) }))
  return parts.length > 1 ? [...requests, { input: MODE_PROMPT + requests.reduce((total, r) => total + r.output, 0), output: full }] : requests
}

// Files measured before, so changing an option doesn't read them again
const cache = new Map<string, { version: string; measured: Promise<Measured> }>()

async function measure(filePath: string): Promise<Measured> {
  const { size, mtimeMs } = await fs.promises.stat(filePath)
  const version = `${size} ${mtimeMs}`
  const cached = cache.get(filePath)
  if (cached?.version === version) return cached.measured

  const measured = inspectFile(filePath).then(({ text, pages, needsClaude }) => {
    const known = needsClaude ? 'x'.repeat(pages * SCANNED_PAGE_CHARS) : text
    if (!known.trim()) throw new Error('No text')
    return { chunks: chunkText(known).map((c) => c.length), parts: splitDocument(known).map((p) => p.length), charsPerToken: charsPerToken(text), pages, needsClaude }
  })
  cache.set(filePath, { version, measured })
  // A file that couldn't be read (open in Excel, say) gets another chance next time
  measured.catch(() => cache.delete(filePath))
  return measured
}

// About 4 in English and 2.5 in Turkish: accented letters, other alphabets and digits take more tokens
function charsPerToken(text: string): number {
  const start = text.slice(0, 20_000)
  if (!start) return 4
  const share = (pattern: RegExp) => (start.match(pattern)?.length ?? 0) / start.length
  return Math.max(1.5, 4 - 13 * share(/(?![A-Za-z])\p{L}/gu) - 3 * share(/\d/g))
}

// Up to `max` items, taken evenly from the whole list
function spread<T>(items: T[], max: number): T[] {
  return items.length <= max ? items : Array.from({ length: max }, (_, i) => items[Math.floor((i * items.length) / max)])
}
