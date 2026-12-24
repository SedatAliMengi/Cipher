import fs from 'fs'
import { CHUNK_CHARS, chunkText, OVERVIEW_CHARS } from './aiData'
import { cardParts, charsPerToken, ENTRY_TOKENS, entryCount, isCardMode, type CardMode } from './cards'
import { inspectFile } from './extract'
import { runPool } from './jobs'
import { partShare, splitDocument, textFor, type PromptMode } from './modes'
import { maxPairs } from './recipes'
import type { Estimate, Mode, ProcessOptions, SourceRef } from './types'
import { costOf, type Tokens } from './usage'

// What a run would cost, worked out on this computer without calling Claude or downloading links.
// The token numbers below were chosen to match what real runs on Claude Haiku 4.5 cost. Newer models count the same text
// as more tokens and think before they answer, so theirs are multiplied to match real runs as well.
const MORE_TOKENS: Record<string, Tokens> = { 'claude-haiku-5-5': { input: 1.3, output: 2.6 } }

type FileRef = Extract<SourceRef, { kind: 'file' }>
// The lengths (in characters) of the pieces each kind of run would send. Kept instead of the text, to save memory.
// `shortParts` are the parts without the reference lists, which most modes leave out.
type Measured = { chunks: number[]; parts: number[]; shortParts: number[]; charsPerToken: number; pages: number; needsClaude: boolean }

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
const RESULT_TOKENS: Record<Exclude<PromptMode, CardMode>, number> = { 'knowledge-base': 3200, 'student-summary': 1100, 'academic-research': 5000, analytics: 2300 }

export async function estimateCost({ model, sources, mode, options }: { model: string; sources: SourceRef[]; mode: Mode; options: ProcessOptions }): Promise<Estimate> {
  if (mode !== 'plain-text' && costOf(model, []) === null) return { costUsd: null, notes: [`Cipher doesn't know the price of ${model}.`] }

  const files = sources.filter((s): s is FileRef => s.kind === 'file')
  const sample = spread(files, MAX_FILES_READ)
  const measured = await runPool(sample, READ_CONCURRENCY, (file) => measure(file.path).catch(() => null))
  const readable = measured.filter((m) => m !== null)
  const unreadable = sample.filter((_, i) => !measured[i])

  const notes: string[] = []
  const links = sources.length - files.length
  if (links && mode === 'plain-text') notes.push(`Web pages are free too. Only a link to an image or ${options.readVisuals ? 'a PDF' : 'a scanned PDF'} costs something.`)
  else if (links) notes.push(`${links === 1 ? "The link isn't" : `The ${links} links aren't`} included, because the cost is only known after downloading.`)
  if (unreadable.length === 1) notes.push(`${unreadable[0].name} isn't included, because it couldn't be read.`)
  else if (unreadable.length) notes.push(`${unreadable.length} files aren't included, because they couldn't be read.`)
  if (sample.length < files.length) notes.push(`Based on ${sample.length} of the ${files.length} files.`)
  if (readable.some((m) => m.needsClaude)) notes.push('Images and scanned pages are a rough guess, because their text is only known after Claude reads them.')
  if (!readable.length) return { costUsd: links && !files.length && mode === 'plain-text' ? 0 : null, notes }

  const more = MORE_TOKENS[model.replace(/-\d{8}$/, '')] ?? { input: 1, output: 1 }
  const requests = readable.flatMap((m) => fileRequests(m, mode, options)).map((r) => ({ input: r.input * more.input, output: r.output * more.output }))
  if (!requests.length) return { costUsd: 0, notes }
  const cost = costOf(model, requests)
  if (cost === null) return { costUsd: null, notes: [`Cipher doesn't know the price of ${model}.`] }
  return { costUsd: cost * (files.length / sample.length), notes }
}

// Pages are counted one by one here. They are sent ten at a time, but that costs the same.
function fileRequests(file: Measured, mode: Mode, options: ProcessOptions): Tokens[] {
  const pagesRead = file.needsClaude || options.readVisuals ? file.pages : 0
  return [...Array<Tokens>(pagesRead).fill(PAGE), ...writingRequests(file, mode, options)]
}

function writingRequests(file: Measured, mode: Mode, options: ProcessOptions): Tokens[] {
  if (mode === 'plain-text') return []
  if (mode === 'ai-data') return aiDataRequests(file, options)
  if (isCardMode(mode)) return cardRequests({ ...file, parts: file.shortParts }, mode, options)
  return modeRequests(mode === 'academic-research' ? file : { ...file, parts: file.shortParts }, mode)
}

// Every part writes its share of the cards, and they are joined without Claude
function cardRequests({ parts, charsPerToken }: Measured, mode: CardMode, { amount }: ProcessOptions): Tokens[] {
  const length = parts.reduce((total, chars) => total + chars, 0)
  const output = entryCount(mode, amount, length) * ENTRY_TOKENS[mode] * (4 / charsPerToken)
  const count = Math.max(parts.length, cardParts(mode, amount, length, charsPerToken))
  return Array<Tokens>(count).fill({ input: MODE_PROMPT + length / count / charsPerToken, output: output / count })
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
function modeRequests({ parts, charsPerToken }: Measured, mode: keyof typeof RESULT_TOKENS): Tokens[] {
  const full = RESULT_TOKENS[mode] * (4 / charsPerToken)
  const length = parts.reduce((total, chars) => total + chars, 0)
  const requests = parts.map((chars) => ({ input: MODE_PROMPT + chars / charsPerToken, output: Math.min(full * partShare(chars, length), 800 + (1.5 * chars) / charsPerToken) }))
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
    const lengths = (pieces: string[]) => pieces.map((piece) => piece.length)
    return { chunks: lengths(chunkText(known)), parts: lengths(splitDocument(known)), shortParts: lengths(splitDocument(textFor('flashcards', known))), charsPerToken: charsPerToken(text), pages, needsClaude }
  })
  cache.set(filePath, { version, measured })
  // A file that couldn't be read (open in Excel, say) gets another chance next time
  measured.catch(() => cache.delete(filePath))
  return measured
}

// Up to `max` items, taken evenly from the whole list
function spread<T>(items: T[], max: number): T[] {
  return items.length <= max ? items : Array.from({ length: max }, (_, i) => items[Math.floor((i * items.length) / max)])
}
