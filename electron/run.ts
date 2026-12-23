import path from 'path'
import { generateAiData, type AiDataResult } from './aiData'
import { createClient, describeClaudeError, isAccountLevelError, isOutage, type ClaudeClient } from './claude'
import { combineResults, type CombinedResult } from './combine'
import { extractSource, type Extracted } from './extract'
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

export async function runSources({ apiKey, ...input }: RunInput & { apiKey: string }, hooks: Hooks): Promise<RunOutput> {
  const client = createClient(apiKey, hooks.shouldStop)
  try {
    const outcome = input.sources.length === 1 ? await runOne(client, input, hooks) : await runMany(client, input, hooks)
    return { ...outcome, sources: input.sources.map((s) => s.name), costUsd: client.usage.costUsd(input.model) }
  } catch (err) {
    const costUsd = client.usage.costUsd(input.model)
    const stoppedHalfway = err instanceof StoppedError && client.usage.requests.length > 0
    const message = stoppedHalfway ? "Stopped while reading the document, so there's nothing to save yet." : describeClaudeError(err)
    throw new RunError(costUsd ? `${message} This attempt cost ${costUsd < 0.01 ? 'less than $0.01' : `about $${costUsd.toFixed(2)}`}.` : message, costUsd)
  }
}

async function runOne(client: ClaudeClient, { model, sources: [source], mode, options }: RunInput, hooks: Hooks): Promise<Outcome> {
  const { text, method, gap } = await readSource(client, model, source, options, hooks)
  const shared = { sourceText: text, note: `Read as: ${method}` }
  if (mode === 'ai-data') {
    const data = withGap(await generateAiData({ client, model, source: source.name, text, options }, hooks), gap)
    // Without a title from Claude, the overview falls back to the file's name
    const title = data.overview.title === source.name ? displayName(source) : data.overview.title
    return { ...shared, kind: 'ai-data', mode, data, title, pairs: data.pairs.length }
  }
  const { data, gap: modeGap } = await runMode(client, model, mode, text, hooks)
  if (gap || modeGap) shared.note += `. ${sentences(gap, modeGap)}`
  return { ...shared, kind: 'document', mode, data, title: documentTitle(data) || displayName(source) }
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
      onProgress: (label, done, total) => hooks.onProgress(`File ${i + 1} of ${sources.length}, ${source.name}: ${label}`, done, total),
    }
    try {
      const { text, method, gap } = await readSource(client, model, source, options, fileHooks)
      if (mode === 'ai-data') results.push(withGap(await generateAiData({ client, model, source: source.name, text, options }, fileHooks), gap))
      else {
        const { data, gap: modeGap } = await runMode(client, model, mode, text, fileHooks)
        items.push({ name: source.name, method: gap || modeGap ? `${method}. ${sentences(gap, modeGap)}` : method, text, data })
      }
      finished.push(source)
    } catch (err) {
      if (err instanceof StoppedError) break
      failures.push({ file: source.name, reason: describeClaudeError(err) })
      // A bad key, an empty balance or Claude being down would fail every remaining file the same way
      if (isAccountLevelError(err) || isOutage(err)) break
    }
  }

  const notReached = sources.slice(finished.length + failures.length)
  const why = hooks.shouldStop() ? 'not processed: stopped early' : 'not processed: skipped after an account or connection error'
  failures.push(...notReached.map((s) => ({ file: s.name, reason: why })))
  if (!finished.length && hooks.shouldStop() && notReached.length === sources.length) throw new StoppedError()
  if (!finished.length) throw new Error(failures[0] ? `No file could be processed. ${failures[0].file}: ${failures[0].reason}` : 'Nothing was processed.')

  const others = finished.length - 1
  const shared = { title: displayName(finished[0]) + (others ? ` and ${others} more` : ''), sourceText: '', failed: failures.length }
  if (mode === 'ai-data') {
    const data = combineResults(results, failures)
    return { ...shared, kind: 'combined', mode, data, pairs: data.stats.pairs }
  }
  return { ...shared, kind: 'batch', mode, data: { mode, items, failures } }
}

async function readSource(client: ClaudeClient, model: string, source: SourceRef, options: ProcessOptions, hooks: Hooks): Promise<Extracted> {
  const extracted = await extractSource(source, { ...hooks, client, model, readVisuals: options.readVisuals })
  if (!extracted.text.trim()) throw new Error(`No text could be found in ${source.name}.`)
  return extracted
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
