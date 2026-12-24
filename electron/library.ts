import { randomUUID } from 'crypto'
import fs from 'fs'
import path from 'path'
import type { Run, RunSummary } from './types'

// Every finished run, saved as <folder>/<id>.json. index.json only makes listing fast: the run files are the truth,
// so the index is repaired from them whenever it's missing, damaged or behind.

type OmitEach<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
export type NewRun = OmitEach<Run, 'id' | 'createdAt' | 'updatedAt'>
export type Library = ReturnType<typeof createLibrary>

const MAX_TITLE = 120
const TRASH_DAYS = 30
// Ids come from the window, so only the exact shape Cipher creates is accepted; anything else could point outside the folder
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const KINDS = ['document', 'batch', 'ai-data', 'combined']

export function createLibrary(folder: string) {
  const trash = path.join(folder, 'trash')
  const indexFile = path.join(folder, 'index.json')
  const { run: queued, idle } = createQueue()
  let index: Map<string, RunSummary> | null = null

  const loadIndex = async () => (index ??= await readIndex(folder, indexFile))

  // A failed index write loses nothing: the next start repairs it from the run files
  const saveIndex = (entries: Map<string, RunSummary>) =>
    writeAtomic(indexFile, JSON.stringify([...entries.values()])).catch((err) => console.error('Could not write the library index', err))

  const save = async (run: Run): Promise<RunSummary> => {
    const entries = await loadIndex()
    await writeAtomic(fileFor(folder, run.id), JSON.stringify(run))
    const summary = summarize(run)
    entries.set(run.id, summary)
    await saveIndex(entries)
    return summary
  }

  // Changes a run's title or content. Returning the same object from `change` means nothing changed, so nothing is written.
  const update = (id: string, change: (run: Run) => Run): Promise<Run> =>
    queued(async () => {
      const run = await readRun(folder, id)
      const changed = change(run)
      if (changed === run) return run
      const next = { ...changed, id, createdAt: run.createdAt, updatedAt: new Date().toISOString() }
      await save(next).catch((err) => {
        throw new Error(`The change couldn't be saved: ${describeFileError(err)}`)
      })
      return next
    })

  return {
    // Resolves when everything asked for so far is on disk
    idle,

    list: (): Promise<RunSummary[]> =>
      queued(async () => [...(await loadIndex()).values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt))),

    get: (id: string): Promise<Run> => queued(() => readRun(folder, id)),

    add: (run: NewRun): Promise<RunSummary> =>
      queued(() => {
        const now = new Date().toISOString()
        return save({ ...run, id: randomUUID(), title: shorten(run.title) || 'Untitled', createdAt: now, updatedAt: now }).catch((err) => {
          throw new Error(`The result couldn't be saved in the library: ${describeFileError(err)}`)
        })
      }),

    update,

    rename: async (id: string, title: string): Promise<RunSummary> => {
      const clean = tidy(title)
      if (!clean) throw new Error('Enter a title.')
      if ([...clean].length > MAX_TITLE) throw new Error(`Titles can have up to ${MAX_TITLE} characters.`)
      return summarize(await update(id, (run) => (run.title === clean ? run : { ...run, title: clean })))
    },

    delete: (id: string): Promise<void> =>
      queued(async () => {
        const entries = await loadIndex()
        const file = fileFor(folder, id)
        await fs.promises.mkdir(trash, { recursive: true })
        // The file's date becomes the day it was deleted, which is what purgeTrash goes by
        const now = new Date()
        try {
          await fs.promises.utimes(file, now, now)
          await move(file, fileFor(trash, id))
        } catch (err) {
          if (!isMissing(err)) throw new Error(`This result couldn't be deleted: ${describeFileError(err)}`)
        }
        entries.delete(id)
        await saveIndex(entries)
      }),

    restore: (id: string): Promise<RunSummary> =>
      queued(async () => {
        const entries = await loadIndex()
        const file = fileFor(folder, id)
        // Undo pressed twice: it's already back
        if (!fs.existsSync(file)) {
          await move(fileFor(trash, id), file).catch((err) => {
            throw new Error(isMissing(err) ? "This result isn't in Cipher's trash any more, so it can't be restored." : `This result couldn't be restored: ${describeFileError(err)}`)
          })
        }
        const summary = summarize(await readRun(folder, id))
        entries.set(id, summary)
        await saveIndex(entries)
        return summary
      }),

    purgeTrash: (now = Date.now()): Promise<void> =>
      queued(async () => {
        for (const id of await idsIn(trash)) {
          const file = fileFor(trash, id)
          const { mtimeMs } = await fs.promises.stat(file)
          if (now - mtimeMs > TRASH_DAYS * 86_400_000) await fs.promises.unlink(file)
        }
      }),
  }
}

const GONE = "This result isn't in the library any more. It may have been deleted."

function fileFor(folder: string, id: string): string {
  if (typeof id !== 'string' || !ID.test(id)) throw new Error("This isn't a valid result.")
  return path.join(folder, `${id}.json`)
}

async function idsIn(folder: string): Promise<string[]> {
  const names = await fs.promises.readdir(folder).catch((err) => {
    if (isMissing(err)) return []
    throw err
  })
  return names.filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -5)).filter((id) => ID.test(id))
}

async function readRun(folder: string, id: string): Promise<Run> {
  const file = fileFor(folder, id)
  let text: string
  try {
    text = await fs.promises.readFile(file, 'utf8')
  } catch (err) {
    throw new Error(isMissing(err) ? GONE : `This result couldn't be read: ${describeFileError(err)}`)
  }
  const run = parseJson(text) as Run | undefined
  if (!isSummary(run) || run.id !== id || !run.data || typeof run.data !== 'object') throw new Error(`This result's file is damaged and can't be opened: ${file}`)
  return run
}

// The saved index, with every run it's missing or behind on read again from its own file
async function readIndex(folder: string, indexFile: string): Promise<Map<string, RunSummary>> {
  const saved = new Map<string, RunSummary>()
  let savedAt = 0
  try {
    const entries = parseJson(await fs.promises.readFile(indexFile, 'utf8'))
    if (Array.isArray(entries)) for (const entry of entries) if (isSummary(entry)) saved.set(entry.id, entry)
    savedAt = (await fs.promises.stat(indexFile)).mtimeMs
  } catch {
    // no index yet, or an unreadable one: every run file is read below
  }

  const entries = new Map<string, RunSummary>()
  for (const id of await idsIn(folder)) {
    try {
      const known = saved.get(id)
      const { mtimeMs } = await fs.promises.stat(fileFor(folder, id))
      entries.set(id, known && mtimeMs <= savedAt ? known : summarize(await readRun(folder, id)))
    } catch (err) {
      // One damaged file is left out (and left where it is) instead of taking the whole list down
      console.error('Skipped a run in the library', err)
    }
  }
  return entries
}

function isSummary(value: unknown): value is RunSummary {
  const run = value as Partial<RunSummary> | null | undefined
  return (
    !!run &&
    typeof run === 'object' &&
    typeof run.id === 'string' &&
    typeof run.kind === 'string' &&
    KINDS.includes(run.kind) &&
    typeof run.title === 'string' &&
    typeof run.mode === 'string' &&
    typeof run.createdAt === 'string' &&
    Array.isArray(run.sources)
  )
}

function summarize(run: Run): RunSummary {
  const { id, kind, mode, origin, title, sources, createdAt, updatedAt, costUsd, pairs, failed, skipped } = run
  return { id, kind, mode, origin, title, sources, createdAt, updatedAt, costUsd, ...(pairs !== undefined && { pairs }), ...(failed !== undefined && { failed }), ...(skipped !== undefined && { skipped }) }
}

const tidy = (title: string) => String(title).replace(/\s+/g, ' ').trim()

function shorten(title: string): string {
  const letters = [...tidy(title)]
  return letters.length > MAX_TITLE ? `${letters.slice(0, MAX_TITLE - 1).join('').trimEnd()}…` : letters.join('')
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

// --- Safe file writing, also used by the settings ----------------------------------

// Runs tasks one after another, so two changes to the same file can't overwrite each other
export function createQueue() {
  let last: Promise<unknown> = Promise.resolve()
  return {
    run<T>(task: () => Promise<T>): Promise<T> {
      const result = last.then(task)
      last = result.catch(() => {})
      return result
    },
    idle: (): Promise<void> => last.then(() => {}),
  }
}

// Writes next to the target and then swaps it in, so a crash or a full disk never leaves a half-written file
export async function writeAtomic(file: string, content: string): Promise<void> {
  await fs.promises.mkdir(path.dirname(file), { recursive: true })
  const temporary = `${file}.tmp`
  try {
    const handle = await fs.promises.open(temporary, 'w')
    try {
      await handle.writeFile(content, 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
    await move(temporary, file)
  } catch (err) {
    await fs.promises.unlink(temporary).catch(() => {})
    throw err
  }
}

// Antivirus and backup programs on Windows hold new files open for a moment, so a refused move is tried again
async function move(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fs.promises.rename(from, to)
    } catch (err) {
      if (attempt >= 6 || !['EPERM', 'EACCES', 'EBUSY'].includes(errorCode(err))) throw err
      await new Promise((resolve) => setTimeout(resolve, attempt * 50))
    }
  }
}

const errorCode = (err: unknown) => (err as NodeJS.ErrnoException | undefined)?.code ?? ''
const isMissing = (err: unknown) => errorCode(err) === 'ENOENT'

// Why a file couldn't be read or written, in words for the interface
export function describeFileError(err: unknown): string {
  switch (errorCode(err)) {
    case 'ENOSPC':
      return 'the disk is full.'
    case 'EPERM':
    case 'EACCES':
    case 'EROFS':
      return "Cipher isn't allowed to use this file or folder."
    case 'EBUSY':
      return 'the file is open in another program.'
    case 'ENOENT':
      return "the file or folder doesn't exist."
  }
  return err instanceof Error ? err.message : String(err)
}
