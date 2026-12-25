// Stands in for the server: the same functions the desktop app offers its screens, answered with examples.
// Nothing leaves the browser and no document is read. The real site replaces this file.
import { isSupported, MAX_FOLDER_FILES, SUPPORTED_EXTENSIONS } from '../../electron/fileTypes'
import type { CipherApi, DocumentMode, ExpandedPaths, Progress, Run, RunSummary } from '../../electron/types'
import { plural } from '../../src/lib/format'
import { account, change, leftToday, PLANS, type SavedRun } from './account'
import { download } from './download'
import { RESULTS, SOURCE_TEXT, TITLE } from './results'
import { closedReason, idOf, record } from './site'

const EXAMPLE_NOTE = "Example result. This preview doesn't read your files yet."
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function sortOut(names: string[]): ExpandedPaths {
  const files = names.filter(isSupported)
  return { files: files.slice(0, MAX_FOLDER_FILES), unsupported: names.filter((name) => !isSupported(name)), truncated: files.length > MAX_FOLDER_FILES ? ['this folder'] : [] }
}

// The browser's own window for choosing files
function choose(folder: boolean): Promise<string[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    if (folder) input.webkitdirectory = true
    else input.accept = SUPPORTED_EXTENSIONS.join(',')
    input.onchange = () => resolve([...(input.files ?? [])].map((file) => file.webkitRelativePath || file.name))
    input.oncancel = () => resolve([])
    input.click()
  })
}

const summaryOf = ({ deleted: _, ...run }: SavedRun): RunSummary => run

function find(id: string): SavedRun {
  const run = account().person && account().runs.find((r) => r.id === id)
  if (!run) throw new Error('It may have been deleted, or you are signed out.')
  return run
}

function update(id: string, next: Partial<SavedRun>): RunSummary {
  const run = { ...find(id), ...next, updatedAt: new Date().toISOString() }
  change({ runs: account().runs.map((r) => (r.id === id ? run : r)) })
  return summaryOf(run)
}

function open(id: string): Run {
  const run = summaryOf(find(id)) as SavedRun
  const { mode } = run
  const data = RESULTS[mode]
  const base = { ...run, note: EXAMPLE_NOTE, sourceText: mode === 'plain-text' ? '' : SOURCE_TEXT }
  if (run.kind !== 'batch') return { ...base, kind: 'document', data }
  return { ...base, kind: 'batch', data: { mode, failures: [], items: run.sources.map((name) => ({ name, method: 'an example', text: SOURCE_TEXT, data })) } }
}

const progress = new Set<(progress: Progress) => void>()
let stopping = false

const STEPS = ['Reading the document…', 'Claude is reading it…', 'Writing the result…', 'Checking it against the document…']
const STEP_MS = 1100

const later = async () => {
  throw new Error("This isn't part of the website.")
}

export const api: CipherApi = {
  getFilePath: (file) => file.name,
  pickSources: async (kind) => sortOut(await choose(kind === 'folder')),
  expandPaths: async (names) => sortOut(names),

  estimate: async (sources, mode) => {
    await wait(200)
    const closed = closedReason()
    if (closed) return { costUsd: 0, notes: ['Nothing new right now', closed] }
    if (mode === 'plain-text') return { costUsd: 0, notes: ["Clean text doesn't count towards your limit"] }
    const { person, plan } = account()
    if (!person) return { costUsd: 0, notes: ['Free, after you sign in'] }
    const left = leftToday()
    if (sources.length > PLANS[plan].files) return { costUsd: 0, notes: [`You can add up to ${plural(PLANS[plan].files, 'file')} at once`] }
    if (!left) return { costUsd: 0, notes: ["You've used today's results", 'New ones are ready at midnight.'] }
    if (sources.length > left) return { costUsd: 0, notes: [`You have ${plural(left, 'result')} left today`, `These files need ${sources.length}.`] }
    return { costUsd: 0, notes: [`Uses ${sources.length} of the ${plural(left, 'result')} you have left today`] }
  },

  process: async (sources, mode) => {
    stopping = false
    const closed = closedReason()
    if (closed) throw new Error(closed)
    const many = sources.length > 1
    const total = many ? sources.length : STEPS.length
    const steps = many ? Math.min(sources.length * 2, 12) : STEPS.length
    for (let i = 0; i < steps; i++) {
      const done = (i / steps) * total
      const label = many ? `${sources[Math.floor(done)].name}: ${STEPS[1]}` : STEPS[i]
      for (const listener of progress) listener({ label, done, total })
      await wait(STEP_MS)
      if (stopping) throw new Error('Stopped. Nothing was saved.')
    }
    for (const listener of progress) listener({ label: 'Saving…', done: total, total })
    await wait(500)

    const kind = mode as DocumentMode
    const now = new Date().toISOString()
    const run: SavedRun = {
      id: `run-${Date.now()}`,
      kind: many ? 'batch' : 'document',
      mode: kind,
      origin: 'run',
      title: many ? `${sources[0].name} and ${plural(sources.length - 1, 'more file')}` : TITLE,
      sources: sources.map((source) => source.name),
      createdAt: now,
      updatedAt: now,
      costUsd: null,
    }
    const counted = kind === 'plain-text' ? [] : sources.map(() => kind)
    change({ runs: [run, ...account().runs], today: [...account().today, ...counted] })
    // No Claude here, so nothing was spent
    for (const _ of sources) record({ kind: 'result', who: idOf(account().person?.email ?? ''), mode: kind, costUsd: 0 })
    return summaryOf(run)
  },
  stop: async () => {
    stopping = true
  },
  onProgress: (callback) => {
    progress.add(callback)
    return () => progress.delete(callback)
  },

  listRuns: async () => (account().person ? account().runs.filter((run) => !run.deleted).map(summaryOf) : []),
  getRun: async (id) => open(id),
  renameRun: async (id, title) => update(id, { title }),
  deleteRun: async (id) => void update(id, { deleted: true }),
  restoreRun: async (id) => update(id, { deleted: false }),
  // The browser shows its own message for a download, so "success" stays false and Cipher adds none
  downloadRun: async (id, format, item) => {
    await download(open(id), format, item)
    return { success: false }
  },
  getSettings: async () => account().settings,
  saveSettings: async (settings) => {
    change({ settings })
    return settings
  },
  getAppInfo: async () => ({ version: 'preview', model: 'Claude Haiku 5.5', hasApiKey: true, dataFolder: '', spentUsd: 0 }),

  // Only in the desktop app
  exportRun: later,
  showLastDownload: later,
  updatePairs: later,
  combineRuns: later,
  pickDatasets: later,
  importDatasets: later,
  openDataFolder: later,
}
