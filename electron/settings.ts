import fs from 'fs'
import { isDataKind } from './dataKinds'
import { createQueue, describeFileError, writeAtomic } from './library'
import type { Amount, Mode, Settings } from './types'

const DEFAULTS: Settings = { defaultMode: 'student-summary', options: { amount: 'normal', review: true, extras: true, content: 'auto', thorough: false, readVisuals: false } }
// AI training data is on the shelf, so it can't be what new jobs start with
const MODES: Mode[] = ['student-summary', 'flashcards', 'quiz', 'academic-research', 'knowledge-base', 'analytics', 'plain-text']
const AMOUNTS: Amount[] = ['few', 'normal', 'many']

export function createSettings(file: string) {
  const { run: queued, idle } = createQueue()
  return {
    idle,

    get: (): Promise<Settings> =>
      queued(async () => {
        try {
          return cleanSettings(JSON.parse(await fs.promises.readFile(file, 'utf8')))
        } catch {
          // not saved yet, or unreadable
          return cleanSettings(null)
        }
      }),

    save: (settings: Settings): Promise<Settings> =>
      queued(async () => {
        const clean = cleanSettings(settings)
        await writeAtomic(file, JSON.stringify(clean, null, 2)).catch((err) => {
          throw new Error(`The settings couldn't be saved: ${describeFileError(err)}`)
        })
        return clean
      }),
  }
}

// Takes each field on its own, so one bad or missing value doesn't reset the others
function cleanSettings(value: unknown): Settings {
  const saved = (value ?? {}) as { defaultMode?: Mode; options?: Record<string, unknown> | null }
  const flag = (name: Exclude<keyof Settings['options'], 'content' | 'amount'>) => {
    const option = saved.options?.[name]
    return typeof option === 'boolean' ? option : DEFAULTS.options[name]
  }
  return {
    defaultMode: MODES.find((mode) => mode === saved.defaultMode) ?? DEFAULTS.defaultMode,
    options: {
      amount: AMOUNTS.find((amount) => amount === saved.options?.amount) ?? DEFAULTS.options.amount,
      review: flag('review'),
      extras: flag('extras'),
      content: isDataKind(saved.options?.content) ? saved.options.content : 'auto',
      thorough: flag('thorough'),
      readVisuals: flag('readVisuals'),
    },
  }
}
