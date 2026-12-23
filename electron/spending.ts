import fs from 'fs'
import { createQueue, writeAtomic } from './library'

// Everything Claude has charged through Cipher. Kept apart from the library, so deleting runs doesn't lower it.
// savedRunsCost is what the runs in the library add up to: the total can't be less, which also covers a missing or damaged file.
export function createSpending(file: string, savedRunsCost: () => Promise<number>) {
  const { run: queued, idle } = createQueue()
  let total: number | null = null

  const load = async () => (total ??= Math.max(await readTotal(file), await savedRunsCost().catch(() => 0)))

  // Never fails: a problem with this file must not get in the way of a finished result
  const save = (spentUsd: number) =>
    writeAtomic(file, JSON.stringify({ spentUsd })).catch((err) => console.error('Could not write the total spent', err))

  return {
    idle,

    // Reads the total, and writes it down so that it survives runs being deleted
    start: (): Promise<void> => queued(async () => save(await load())),

    total: (): Promise<number> => queued(load),

    // Null when the cost isn't known
    add: (costUsd: number | null): Promise<void> =>
      queued(async () => {
        if (!costUsd) return
        total = (await load()) + costUsd
        await save(total)
      }),
  }
}

async function readTotal(file: string): Promise<number> {
  try {
    const { spentUsd } = JSON.parse(await fs.promises.readFile(file, 'utf8')) as { spentUsd?: unknown }
    return typeof spentUsd === 'number' && Number.isFinite(spentUsd) && spentUsd > 0 ? spentUsd : 0
  } catch {
    return 0
  }
}
