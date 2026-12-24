import path from 'path'
import { generateAiData, type AiDataResult } from './aiData'
import { readCleanText } from './cleanText'
import { createClient, describeClaudeError, isAccountLevelError, isOutage, type ClaudeClient } from './claude'
import { combineResults, type CombinedResult } from './combine'
import { extractSource } from './extract'
import { StoppedError, type Hooks } from './jobs'
import { runMode } from './modes'
import type { BatchItem, BatchResult, DocumentData, DocumentMode, FileNote, Mode, ProcessOptions, SourceRef } from './types'

type Content =
  | { kind: 'document'; mode: DocumentMode; data: DocumentData }
  | { kind: 'batch'; mode: DocumentMode; data: BatchResult }
  | { kind: 'ai-data'; mode: Mode; data: AiDataResult }
  | { kind: 'combined'; mode: Mode; data: CombinedResult }

// A finished run, ready to be saved in the library (a Run without its id and dates)
export type RunOutput = {
  title: string
  sources: string[]
  costUsd: number | null
  note?: string
  sourceText: string
  failed?: number
  pairs?: number
} & Content

type RunInput = { model: string; sources: SourceRef[]; mode: Mode; options: ProcessOptions }
type Outcome = RunOutput extends infer O ? (O extends unknown ? Omit<O, 'sources' | 'costUsd'> : never) : never

// A run that ended without a result, and what it cost anyway
export class RunError extends Error {
  constructor(message: string, readonly costUsd: number | null) {
    super(message)
  }
}

// Clean text also works without an API key, as long as no page or image has to be read by Claude
export async function runSources({ apiKey, ...input }: RunInput & { apiKey?: string }, hooks: Hooks): Promise<RunOutput> {
  const client = createClient(apiKey, hooks.shouldStop)
  // Nothing sent costs nothing, whatever the model
  const cost = () => (client.usage.requests.length ? client.usage.costUsd(input.model) : 0)
  try {
    if (!apiKey && input.mode !== 'plain-text') throw new Error('Claude API key not set. Add CLAUDE_API_KEY to the .env file and restart Cipher.')
    const outcome = input.sources.length === 1 ? await runOne(client, input, hooks) : await runMany(client, input, hooks)
    return { ...outcome, sources: input.sources.map((s) => s.name), costUsd: cost() }
  } catch (err) {
    const costUsd = cost()
    const stoppedHalfway = err instanceof StoppedError && client.usage.requests.length > 0
    const message = stoppedHalfway ? "Stopped while reading the document, so there's nothing to save yet." : describeClaudeError(err)
    throw new RunError(costUsd ? `${message} This attempt cost ${costUsd < 0.01 ? 'less than $0.01' : `about $${costUsd.toFixed(2)}`}.` : message, costUsd)
  }
}

async function runOne(client: ClaudeClient, { model, sources: [source], mode, options }: RunInput, hooks: Hooks): Promise<Outcome> {
  if (mode === 'ai-data') {
    const { data, text, method } = await makeDataset(client, model, source, options, hooks)
    // Without a title from Claude, the overview falls back to the file's name
    const title = data.overview.title === source.name ? displayName(source) : data.overview.title
    return { kind: 'ai-data', mode, data, title, pairs: data.pairs.length, sourceText: text, note: `Read as: ${method}` }
  }
  const { data, text, method } = await convertDocument(client, model, mode, source, options, hooks)
  return { kind: 'document', mode, data, title: documentTitle(data) || displayName(source), sourceText: text, note: `Read as: ${method}` }
}

async function runMany(client: ClaudeClient, { model, sources, mode, options }: RunInput, hooks: Hooks): Promise<Outcome> {
  const results: AiDataResult[] = []
  const items: BatchItem[] = []
  const finished: SourceRef[] = []
  const failures: FileNote[] = []

  for (const [i, source] of sources.entries()) {
    if (hooks.shouldStop()) break
    const fileHooks: Hooks = {
      ...hooks,
      onProgress: (label, done, total) => hooks.onProgress(`File ${i + 1} of ${sources.length}, ${source.name}: ${label}`, i + done / (total || 1), sources.length),
    }
    try {
      if (mode === 'ai-data') results.push((await makeDataset(client, model, source, options, fileHooks)).data)
      else items.push({ name: source.name, ...(await convertDocument(client, model, mode, source, options, fileHooks)) })
      finished.push(source)
    } catch (err) {
      if (err instanceof StoppedError) break
      failures.push({ file: source.name, reason: describeClaudeError(err) })
      // A bad key, an empty balance or Claude being down would fail every remaining file the same way.
      // Most files don't need Claude for clean text, so those go on.
      if (mode !== 'plain-text' && (isAccountLevelError(err) || isOutage(err))) break
    }
  }

  const notReached = sources.slice(finished.length + failures.length)
  const why = hooks.shouldStop() ? 'not processed: stopped early' : 'not processed: skipped after an account or connection error'
  failures.push(...notReached.map((s) => ({ file: s.name, reason: why })))
  if (!finished.length && hooks.shouldStop() && notReached.length === sources.length) throw new StoppedError()
  if (!finished.length) throw new Error(failures[0] ? `No file could be processed. ${failures[0].file}: ${failures[0].reason}` : 'Nothing was processed.')

  const others = finished.length - 1
  const shared = { title: displayName(finished[0]) + (others ? ` and ${others} more` : ''), sourceText: '', failed: failures.length, ...(notReached.length && { skipped: notReached.length }) }
  if (mode === 'ai-data') {
    const data = combineResults(results, failures)
    return { ...shared, kind: 'combined', mode, data, pairs: data.stats.pairs }
  }
  return { ...shared, kind: 'batch', mode, data: { mode, items, failures } }
}

async function makeDataset(client: ClaudeClient, model: string, source: SourceRef, options: ProcessOptions, hooks: Hooks) {
  const { text, method, gap, next } = await readSource(client, model, source, options, hooks)
  return { data: withGap(await generateAiData({ client, model, source: source.name, text, options }, next), gap), text, method }
}

// One document in one of the document modes; `method` also says what is missing
async function convertDocument(client: ClaudeClient, model: string, mode: DocumentMode, source: SourceRef, options: ProcessOptions, hooks: Hooks): Promise<Omit<BatchItem, 'name'>> {
  if (mode === 'plain-text') {
    const { data, method, gap } = await readCleanText(source, { ...hooks, client, model, readVisuals: options.readVisuals, keepsPartial: true })
    if (!data.words) throw new Error(`No text could be found in ${source.name}.`)
    // The result is the text, so it isn't stored a second time
    return { data: { ...data, title: data.title || displayName(source) }, text: '', method: sentences(gap ? `${method}.` : method, gap) }
  }
  const { text, method, gap, next } = await readSource(client, model, source, options, hooks)
  const { data, gap: modeGap } = await runMode(client, model, mode, text, options, next)
  return { data, text, method: sentences(gap || modeGap ? `${method}.` : method, gap, modeGap) }
}

// `next` are the hooks for the work that follows. When Claude read the pages, that was the first half of the progress.
async function readSource(client: ClaudeClient, model: string, source: SourceRef, options: ProcessOptions, hooks: Hooks) {
  const sent = client.usage.requests.length
  const half = (start: number): Hooks => ({ ...hooks, onProgress: (label, done, total) => hooks.onProgress(label, start + done / (total || 1) / 2, 1) })
  const extracted = await extractSource(source, { ...half(0), client, model, readVisuals: options.readVisuals })
  if (!extracted.text.trim()) throw new Error(`No text could be found in ${source.name}.`)
  return { ...extracted, next: client.usage.requests.length > sent ? half(0.5) : hooks }
}

const sentences = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' ')

// Pages missing from the source are missing from the dataset too
function withGap(data: AiDataResult, gap: string | undefined): AiDataResult {
  return gap ? { ...data, warning: sentences(gap, data.warning) } : data
}

function documentTitle(data: DocumentData): string {
  if ('title' in data) return data.title.trim()
  return 'main_topic' in data ? data.main_topic.trim() : ''
}

// "report.pdf" -> "report", "https://site.com/a/" -> "site.com/a"
function displayName(source: SourceRef): string {
  return source.kind === 'file' ? path.parse(source.name).name : source.name.replace(/^https?:\/\//i, '').replace(/\/+$/, '')
}
