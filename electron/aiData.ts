import { askForJson, describeClaudeError, isRequestLevelError, type ClaudeClient } from './claude'
import { isDataKind, isPairType, type DataKind, type PairType } from './dataKinds'
import { knownNumbers, quoteFound, unknownNumbers } from './evidence'
import {
  alpacaRows,
  approxTokens,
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
import { StoppedError, type Hooks } from './jobs'
import { chunkPrompt, chunkSchema, maxPairs, overviewPrompt, overviewSchema, reviewPrompt, reviewSchema, type Overview } from './recipes'

export type AiDataOptions = {
  review: boolean
  extras: boolean
  // Datasets made before December 2026 don't have these two
  content?: DataKind | 'auto'
  thorough?: boolean
}
export type { Overview }
export type AiDataStats = {
  source: string
  title: string
  language: string
  model: string
  created_at: string
  options: AiDataOptions
  chunks: number
  pairs: number
  rows: { training: number; preferences: number; conversations: number }
  // numbers: answers with a number the passage doesn't contain (not counted before December 2026)
  // wording: answers that talk about "the passage", which the reader of a dataset never sees
  dropped: { unverified: number; review: number; duplicates: number; numbers?: number; wording?: number }
  approx_source_tokens: number
  approx_dataset_tokens: number
  skipped_chunks: number[]
  unreviewed_chunks: number
  // Why the double-check failed, once per reason
  review_errors?: string[]
  // Chunks that are only a list of references, which Claude isn't asked about
  reference_chunks?: number[]
  // Pairs deleted or reworded in the editor; left out again when datasets are combined
  removed_pairs?: RemovedPair[]
}
export type AiDataResult = {
  overview: Overview
  chunks: Chunk[]
  pairs: Pair[]
  conversations: Conversation[]
  stats: AiDataStats
  warning?: string
}
export type AiDataInput = { client: ClaudeClient; model: string; source: string; text: string; options: AiDataOptions }

export const CHUNK_CHARS = 8000 // ≈ 2,000 tokens
const CONCURRENCY = 3
// Enough of a document for its title, language, summary and kind
export const OVERVIEW_CHARS = 15000
// How much of the previous passage goes along, so "he" or "this method" can be understood
const BEFORE_CHARS = 500
const MIN_REVIEW_SCORE = 3
// Claude is asked for 4 to 6 messages, and sometimes doesn't stop there
const MAX_CONVERSATION = 8

// Split at paragraph breaks, falling back to line breaks, sentence ends, spaces and hard cuts for oversized pieces.
// A table that continues in the next piece gets its header line(s) again, so its columns keep their names.
export function chunkText(text: string, maxChars = CHUNK_CHARS): string[] {
  const paragraphs = text
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .flatMap((p) => (p.length > maxChars ? splitLong(p, maxChars) : [p]))
  return pack(paragraphs, maxChars, '\n\n')
}

function splitLong(paragraph: string, maxChars: number): string[] {
  const lines = paragraph.split('\n')
  const headers = tableHeaders(lines, maxChars)
  const pieces: string[] = []
  let current = ''
  lines.forEach((line, i) => {
    const header = headers[i]
    if (current && current.length + 1 + line.length > maxChars) {
      pieces.push(current)
      current = header
    }
    // A single line that doesn't fit (often a whole paragraph) is cut up by itself
    const room = maxChars - (header ? header.length + 1 : 0)
    const parts = line.length > room ? splitLine(line, room) : [line]
    parts.forEach((part, n) => {
      if (n > 0) {
        pieces.push(current)
        current = header
      }
      current = current ? `${current}\n${part}` : part
    })
  })
  pieces.push(current)
  return pieces.filter((p) => p.trim())
}

// After sentence ends (never inside "3.14" or "example.com"), then after spaces, then anywhere
function splitLine(line: string, maxChars: number): string[] {
  const pieces = [/(?<=[.!?…]\s+)(?=\S)/, /(?<=\s)(?=\S)/].reduce(
    (parts, boundary) => parts.flatMap((p) => (p.length > maxChars ? p.split(boundary) : [p])),
    [line]
  )
  const cut = pieces.flatMap((p) => Array.from({ length: Math.ceil(p.length / maxChars) }, (_, i) => p.slice(i * maxChars, (i + 1) * maxChars)))
  return pack(cut, maxChars, '')
}

// For every line, the header to repeat when a piece starts with that line: '' outside tables and for the header itself
function tableHeaders(lines: string[], maxChars: number): string[] {
  // A header that takes up much of a piece isn't worth repeating
  const usable = (header: string) => (header.length < maxChars / 4 ? header : '')
  const csv = csvHeader(lines)
  if (csv) return lines.map((_, i) => (i ? usable(csv) : ''))

  const headers: string[] = []
  let header = ''
  lines.forEach((line, i) => {
    if (!line.trimStart().startsWith('|')) header = ''
    headers.push(header)
    const isDivider = line.includes('-') && /^\s*\|[\s:|-]+$/.test(line)
    if (isDivider && i > 0 && lines[i - 1].includes('|')) header = usable(`${lines[i - 1]}\n${line}`)
  })
  return headers
}

// The first line of a CSV-like block: nearly all lines have the same number of separators, and the first one has no numbers
function csvHeader(lines: string[]): string {
  const sample = lines.slice(0, 50).filter((line) => line.trim())
  if (sample.length < 3) return ''
  const columns = (line: string, separator: RegExp) => line.replace(/"[^"]*"/g, '').split(separator).length
  // "one, two" is a sentence; "one,two" is a row
  const isTable = [/;(?!\s)/, /\t/, /,(?!\s)/].some((separator) => {
    const count = columns(sample[0], separator)
    return count > 1 && sample.filter((line) => columns(line, separator) === count).length >= sample.length * 0.8
  })
  const hasNumbers = lines[0].split(/[;\t,]/).some((cell) => /^[\s"'$€₺£%+-]*\d[\d\s.:/-]*[\s"'$€₺£%]*$/.test(cell))
  return isTable && !hasNumbers ? lines[0] : ''
}

function pack(pieces: string[], maxChars: number, separator: string): string[] {
  const chunks: string[] = []
  let current = ''
  for (const piece of pieces) {
    if (current && current.length + separator.length + piece.length > maxChars) {
      chunks.push(current)
      current = piece
    } else {
      current = current ? current + separator + piece : piece
    }
  }
  if (current) chunks.push(current)
  return chunks
}

type DraftPair = { kind: DataKind; type?: PairType; instruction: string; output: string; quote: string; variants: string[]; rejected: string }
type Review = { index: number; accurate: boolean; standalone: boolean; score: number; wrong_variants?: number[]; flawed_is_wrong?: boolean }
type ReviewReply = { reviews?: Review[]; conversation_accurate?: boolean }
type ChunkReply = {
  context?: string
  pairs?: { type?: string; instruction?: string; output?: string; quote?: string; variants?: string[]; rejected?: string }[]
  conversation?: Message[]
}
type ChunkOutcome = {
  context: string
  pairs: DraftPair[]
  conversation: Message[] | null
  unverified: number
  wrongNumbers: number
  wording: number
  failedReview: number
  // Why these pairs couldn't be double-checked
  reviewError?: string
}
type Passage = { text: string; before: string; kind: DataKind }

export async function generateAiData({ client, model, source, text, options }: AiDataInput, hooks: Hooks): Promise<AiDataResult> {
  if (hooks.shouldStop()) throw new StoppedError()
  const texts = chunkText(text)
  hooks.onProgress('Reading the document…', 0, texts.length)
  const chosen = options.content ?? 'auto'
  const { overview, kind } = await getOverview(client, model, source, text, chosen === 'auto')
  const passages = texts.map((t, i): Passage => ({ text: t, before: i ? ending(texts[i - 1]) : '', kind: chosen === 'auto' ? (obviousKind(t) ?? kind) : chosen }))

  // Reference lists teach nothing. A document that is nothing else is still read, because it may be about them.
  const references = passages.flatMap((p, i) => (!obviousKind(p.text) && isReferenceList(p.text) ? [i] : []))
  if (references.length === texts.length) references.length = 0

  const outcomes: ChunkOutcome[] = []
  let firstError: unknown
  let next = 0
  let done = 0
  let failedHard = false
  let stoppedByUser = false

  const worker = async () => {
    while (!failedHard && next < texts.length) {
      if (hooks.shouldStop()) {
        stoppedByUser = true
        return
      }
      const index = next++
      try {
        outcomes[index] = references.includes(index) ? NOTHING : await processChunk(client, model, passages[index], overview, options)
      } catch (err) {
        if (err instanceof StoppedError) {
          stoppedByUser = true
          return
        }
        firstError ??= err
        // Request-level errors (bad key, no credit) would fail every remaining chunk the same way
        if (isRequestLevelError(err)) failedHard = true
      }
      hooks.onProgress(`Writing questions and answers… ${++done} of ${texts.length} parts done`, done, texts.length)
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, texts.length) }, worker))

  const chunks: Chunk[] = texts.map((t, i) => {
    const context = outcomes[i]?.context ?? ''
    return { source, chunk: i + 1, context, text: t, search_text: context ? `${context}\n\n${t}` : t, approx_tokens: approxTokens(t) }
  })

  const dropped = { unverified: 0, review: 0, duplicates: 0, numbers: 0, wording: 0 }
  const seen = new Set<string>()
  const pairs: Pair[] = []
  const conversations: Conversation[] = []
  outcomes.forEach((outcome, i) => {
    dropped.unverified += outcome.unverified
    dropped.review += outcome.failedReview
    dropped.numbers += outcome.wrongNumbers
    dropped.wording += outcome.wording
    outcome.pairs.forEach((p, n) => {
      // The same question with two different answers would teach a model to guess, so the first one counts
      const key = normalizeText(p.instruction)
      if (seen.has(key)) {
        dropped.duplicates++
        return
      }
      seen.add(key)
      pairs.push({ id: `${source}#${i + 1}.${n + 1}`, source, chunk: i + 1, ...p })
    })
    if (outcome.conversation) conversations.push({ source, chunk: i + 1, messages: outcome.conversation })
  })

  if (pairs.length === 0) {
    if (stoppedByUser) throw new StoppedError()
    if (firstError) throw firstError
    throw new Error('No usable training pairs came out of this document: every pair failed the checks.')
  }

  const skipped = texts.map((_, i) => i + 1).filter((n) => !outcomes[n - 1])
  const reviewErrors = outcomes.flatMap((o) => o.reviewError ?? [])
  const unreviewed = reviewErrors.length
  const stats: AiDataStats = {
    source,
    title: overview.title,
    language: overview.language,
    model,
    created_at: new Date().toISOString(),
    options: { review: options.review, extras: options.extras, content: chosen, thorough: options.thorough ?? false },
    chunks: texts.length,
    pairs: pairs.length,
    rows: { training: alpacaRows(pairs).length, preferences: preferenceRows(pairs).length, conversations: conversations.length },
    dropped,
    approx_source_tokens: approxTokens(text),
    approx_dataset_tokens: datasetTokens(pairs),
    skipped_chunks: skipped,
    unreviewed_chunks: unreviewed,
    ...(unreviewed && { review_errors: [...new Set(reviewErrors)] }),
    ...(references.length && { reference_chunks: references.map((i) => i + 1) }),
  }

  const warnings: string[] = []
  if (stoppedByUser) warnings.push(`Stopped early: ${texts.length - skipped.length} of ${texts.length} parts of the document were read.`)
  else if (skipped.length) {
    warnings.push(`${skipped.length} of ${texts.length} parts of the document couldn't be read, so their questions are missing. ${describeClaudeError(firstError)}`)
  }
  if (unreviewed) {
    const where = outcomes.flatMap((o, i) => (o.reviewError ? [i + 1] : []))
    warnings.push(`${where.length > 1 ? `Parts ${where.slice(0, -1).join(', ')} and ${where[where.length - 1]}` : `Part ${where[0]}`} couldn't be double-checked, so read those answers yourself. ${[...new Set(reviewErrors)].join(' ')}`)
  }

  return { overview, chunks, pairs, conversations, stats, ...(warnings.length ? { warning: warnings.join(' ') } : {}) }
}

// What the document is, from its beginning and, when it's long, a look at its middle and end
async function getOverview(client: ClaudeClient, model: string, source: string, text: string, chooseKind: boolean): Promise<{ overview: Overview; kind: DataKind }> {
  try {
    const reply = (await askForJson(client, model, overviewPrompt(excerpt(text), chooseKind), overviewSchema(chooseKind))) as Partial<Overview> & { kind?: string }
    const language = (reply.language ?? '').trim().toLowerCase()
    const overview = { title: reply.title?.trim() || source, language: /^[a-z]{2}$/.test(language) ? language : '', summary: reply.summary?.trim() ?? '' }
    return { overview, kind: isDataKind(reply.kind) ? reply.kind : 'articles' }
  } catch (err) {
    // Everything else works without an overview, so carry on unless every request would fail
    if (isRequestLevelError(err)) throw err
    return { overview: { title: source, language: '', summary: '' }, kind: 'articles' }
  }
}

function excerpt(text: string): string {
  if (text.length <= OVERVIEW_CHARS) return text
  const piece = OVERVIEW_CHARS / 5
  const middle = Math.floor((text.length - piece) / 2)
  return [text.slice(0, piece * 3), text.slice(middle, middle + piece), text.slice(-piece)].join('\n\n[...]\n\n')
}

// Tables and code can be recognised without Claude, so they get their own recipe even in the middle of something else
export function obviousKind(passage: string): DataKind | null {
  const lines = passage.split('\n').filter((line) => line.trim())
  const share = (matches: (line: string) => boolean) => lines.filter(matches).reduce((sum, line) => sum + line.length, 0) / Math.max(1, passage.length)
  if (csvHeader(lines) || share((line) => /^\s*\|.*\|\s*$/.test(line)) > 0.6) return 'tables'
  if (lines.length > 5 && share(looksLikeCode) > 0.5) return 'code'
  return null
}

const looksLikeCode = (line: string) =>
  /[{};]\s*$|^\s*(import|from|export|const|let|var|def|class|function|return|public|private|static|#include|using|package|SELECT|INSERT|CREATE)\b.*[({;:=<"'*]|^\s*(\/\/|\$ |<\/?[a-z][\w-]*[ >])|\w\(.*\)\s*[;:{]?\s*$/.test(line)

// The last words of a passage, from the start of a line or sentence
function ending(text: string): string {
  const tail = text.slice(-BEFORE_CHARS)
  if (tail.length === text.length) return tail
  const start = tail.search(/(?<=\n|[.!?…]\s)\S/)
  return tail.slice(Math.max(0, start)).trim()
}

async function processChunk(client: ClaudeClient, model: string, { text: passage, before, kind }: Passage, overview: Overview, options: AiDataOptions): Promise<ChunkOutcome> {
  const pairs = maxPairs(passage.length, CHUNK_CHARS, options.thorough ?? false)
  const prompt = chunkPrompt({ passage, before, overview, kind, pairs, extras: options.extras })
  const reply = (await askForJson(client, model, prompt, chunkSchema(kind, options.extras))) as ChunkReply
  const candidates = (reply.pairs ?? []).map((p) => cleanPair(p, kind)).filter((p) => p.instruction && p.output)
  const quoted = candidates.filter((p) => quoteFound(p.quote, passage))
  const numbers = knownNumbers(passage)
  // A question may bring its own numbers ("my order is 45 days old"), so an answer may repeat those
  const rightNumbers = quoted.filter((p) => !unknownNumbers(p.output, new Set([...numbers, ...knownNumbers(p.instruction)])).length)
  // Unless the document itself talks about a passage, such as a secret one
  const pointsAtPassage = (words: string) => MENTIONS_PASSAGE.test(words) && !MENTIONS_PASSAGE.test(passage)
  const verified = rightNumbers
    .filter((p) => !pointsAtPassage(`${p.instruction}\n${p.output}`))
    .map((p) => ({ ...p, variants: p.variants.filter((v) => !pointsAtPassage(v)), rejected: pointsAtPassage(p.rejected) ? '' : p.rejected }))
  // A passage without one good pair has nothing to talk about, and its conversation wouldn't get double-checked either
  let conversation = verified.length ? validConversation(reply.conversation, numbers, pointsAtPassage) : null

  let kept = verified
  let reviewError: string | undefined
  if (options.review && verified.length > 0) {
    try {
      const request = reviewPrompt(passage, kind, verified, conversation, options.extras)
      const ask = () => askForJson(client, model, request, reviewSchema(options.extras, !!conversation)) as Promise<ReviewReply>
      const review = await ask().catch((err) => {
        if (isRequestLevelError(err) || err instanceof StoppedError) throw err
        return ask()
      })
      const reviews = new Map((review.reviews ?? []).map((r) => [r.index, r]))
      kept = verified.flatMap((p, i) => {
        const verdict = reviews.get(i)
        if (!passesReview(verdict)) return []
        // Training against a "wrong" answer that is actually right would do harm, and so would a wording the answer doesn't fit
        const variants = p.variants.filter((_, n) => !verdict?.wrong_variants?.includes(n + 1))
        return [{ ...p, variants, rejected: verdict?.flawed_is_wrong === false ? '' : p.rejected }]
      })
      if (review.conversation_accurate === false) conversation = null
    } catch (err) {
      // These pairs are already paid for and passed the free checks, so keep them unless every request would fail
      if (isRequestLevelError(err)) throw err
      reviewError = describeClaudeError(err)
    }
  }

  return {
    context: (reply.context ?? '').trim(),
    pairs: kept,
    conversation,
    unverified: candidates.length - quoted.length,
    wrongNumbers: quoted.length - rightNumbers.length,
    wording: rightNumbers.length - verified.length,
    failedReview: verified.length - kept.length,
    reviewError,
  }
}

const NOTHING: ChunkOutcome = { context: '', pairs: [], conversation: null, unverified: 0, wrongNumbers: 0, wording: 0, failedReview: 0 }

// What sources are made of. Citations inside a sentence, like "Smith et al. (2012)", don't count.
const REFERENCE_MARKS = /\bdoi\b|\b(?:PMID|PMC|ISBN|ISSN|S2CID|OCLC|arXiv)\b|\bRetrieved\b|\bpp\. ?\d|\b\d+ ?\(\d+\) ?[:,] ?\d|\((?:19|20)\d\d[a-z]?(?:-\d\d-\d\d)?\)\./gi

// Full of sources from its first quarter to its last, so an article that ends in a few references isn't one
export function isReferenceList(passage: string): boolean {
  const quarter = Math.ceil(passage.length / 4)
  return passage.length > 400 && [0, 1, 2, 3].every((i) => (passage.slice(i * quarter, (i + 1) * quarter).match(REFERENCE_MARKS) ?? []).length >= Math.max(2, quarter / 150))
}

// A pair the reviewer skipped is kept: it has already passed the free checks
function passesReview(review: Review | undefined): boolean {
  return !review || (review.accurate && review.standalone && review.score >= MIN_REVIEW_SCORE)
}

function cleanPair(p: NonNullable<ChunkReply['pairs']>[number], kind: DataKind): DraftPair {
  const instruction = withoutReference(p.instruction ?? '')
  const output = withoutReference(p.output ?? '')
  const rejected = withoutReference(p.rejected ?? '')
  const variants = [...new Set((p.variants ?? []).map(withoutReference))].filter((v) => v && normalizeText(v) !== normalizeText(instruction))
  return {
    kind,
    ...(isPairType(p.type) && { type: p.type }),
    instruction,
    output,
    quote: (p.quote ?? '').trim(),
    variants,
    rejected: normalizeText(rejected) === normalizeText(output) ? '' : rejected,
  }
}

const REFERENCES = [
  /^(?:according to|based on|as (?:stated|described|mentioned|explained) in|in) (?:the|this) (?:(?:above|given|provided) )?(?:passage|text|excerpt|document|section)(?: above)?,\s*/i,
  /^(?:bu |verilen |yukarıdaki )?(?:metne|pasaja|parçaya|belgeye|bölüme) göre,?\s*/i,
]

// "According to the passage, water boils" means nothing without the passage; "Water boils" does
function withoutReference(text: string): string {
  const trimmed = text.trim()
  const rest = REFERENCES.reduce((t, reference) => t.replace(reference, ''), trimmed)
  if (rest === trimmed || !rest) return trimmed
  const first = rest[0] === 'i' && /^(?:bu |verilen |yukarıdaki )?(?:metne|pasaja|parçaya|belgeye|bölüme)/i.test(trimmed) ? 'İ' : rest[0].toUpperCase()
  return first + rest.slice(1)
}

// "The passage doesn't say" means nothing to someone who only sees the conversation
const MENTIONS_PASSAGE = /\b(?:the|this) (?:passage|excerpt)\b(?! of time)|\b(?:the|this) text (?:says|states|mentions|does|describes|suggests|implies|only)|\b(?:the|this) (?:article|document) (?:says|states|mentions|suggests|implies)|\b(?:bu )?(?:pasaj|metin)(?:da|de|a göre|e göre)\b/i

// Training needs a conversation that starts with the user, alternates, and ends with an answer, with no numbers made up on the way
function validConversation(messages: Message[] | undefined, known: Set<string>, pointsAtPassage: (words: string) => boolean): Message[] | null {
  const turns = (messages ?? []).map((m) => ({ role: m.role, content: m.content.trim() })).filter((m) => m.content).slice(0, MAX_CONVERSATION)
  while (turns.length && turns[turns.length - 1].role !== 'assistant') turns.pop()
  const alternates = turns.every((m, i) => m.role === (i % 2 === 0 ? 'user' : 'assistant'))
  const said = (role: string) => turns.filter((m) => m.role === role).map((m) => m.content).join('\n')
  const answers = said('assistant')
  const sound = !pointsAtPassage(answers) && !unknownNumbers(answers, new Set([...known, ...knownNumbers(said('user'))])).length
  return turns.length >= 2 && alternates && sound ? turns : null
}

export function aiDataFiles(result: AiDataResult): Record<string, string> {
  const { overview, pairs, conversations, chunks, stats } = result
  const preferences = preferenceRows(pairs)
  const configs: DatasetConfig[] = [
    { name: 'alpaca', train: 'alpaca.jsonl', rows: stats.rows.training },
    { name: 'chat', train: 'chat.jsonl', rows: stats.rows.training },
    ...(preferences.length ? [{ name: 'preferences', train: 'preferences.jsonl', rows: preferences.length }] : []),
    ...(conversations.length ? [{ name: 'conversations', train: 'conversations.jsonl', rows: conversations.length }] : []),
    { name: 'chunks', train: 'chunks.jsonl', rows: chunks.length },
    { name: 'pairs', train: 'pairs.jsonl', rows: pairs.length },
  ]
  // One file per kind of content, when the dataset has several
  const byKind = kindFiles(pairs)
  configs.push(...byKind.map(({ name, path, rows }) => ({ name, train: path, rows: rows.length })))

  return {
    'pairs.jsonl': jsonl(pairs),
    'alpaca.jsonl': jsonl(alpacaRows(pairs)),
    'chat.jsonl': jsonl(chatRows(pairs)),
    ...(preferences.length ? { 'preferences.jsonl': jsonl(preferences) } : {}),
    ...(conversations.length ? { 'conversations.jsonl': jsonl(conversationRows(conversations)) } : {}),
    'chunks.jsonl': jsonl(chunks),
    ...Object.fromEntries(byKind.map(({ path, rows }) => [path, jsonl(rows)])),
    'stats.json': JSON.stringify(stats, null, 2),
    'README.md': datasetCard({
      title: overview.title,
      summary: overview.summary,
      languages: overview.language ? [overview.language] : [],
      sources: [{ source: stats.source, pairs: pairs.length }],
      models: [stats.model],
      createdAt: stats.created_at,
      reviewed: stats.options.review,
      configs,
      pairs,
    }),
  }
}
