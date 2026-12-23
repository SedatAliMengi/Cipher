import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { RunSummary } from '../../electron/types'
import { useToast } from '../components/ui'
import { errorMessage } from '../lib/format'
import { useNav } from './nav'

type Runs = {
  // Newest first; null while loading
  runs: RunSummary[] | null
  error: string | null
  refresh: () => Promise<void>
  // Deletes with an Undo toast, and leaves the run's page if it's open
  remove: (run: RunSummary) => Promise<void>
  rename: (id: string, title: string) => Promise<void>
  exportZip: (id: string) => Promise<void>
}

const RunsContext = createContext<Runs | null>(null)

export function useRuns(): Runs {
  const value = useContext(RunsContext)
  if (!value) throw new Error('useRuns needs RunsProvider')
  return value
}

export function RunsProvider({ children }: { children: ReactNode }) {
  const [runs, setRuns] = useState<RunSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const toast = useToast()
  const { route, go } = useNav()

  const refresh = useCallback(async () => {
    try {
      setRuns(await window.cipher.listRuns())
      setError(null)
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const value = useMemo<Runs>(() => {
    // Runs an action, then reloads the list; problems show as a toast
    const act = async (action: () => Promise<unknown>) => {
      try {
        await action()
      } catch (err) {
        toast(errorMessage(err))
      }
      await refresh()
    }
    return {
      runs,
      error,
      refresh,
      rename: (id, title) => act(() => window.cipher.renameRun(id, title)),
      remove: (run) =>
        act(async () => {
          await window.cipher.deleteRun(run.id)
          if (route.screen === 'run' && route.id === run.id) go({ screen: run.kind === 'ai-data' || run.kind === 'combined' ? 'datasets' : 'library' })
          toast(`Deleted "${run.title}"`, { label: 'Undo', run: () => void act(() => window.cipher.restoreRun(run.id)) })
        }),
      exportZip: async (id) => {
        try {
          const { success, filePath } = await window.cipher.exportRun(id)
          if (success) toast(`Saved to ${filePath}`)
        } catch (err) {
          toast(errorMessage(err))
        }
      },
    }
  }, [runs, error, refresh, route, go, toast])

  return <RunsContext.Provider value={value}>{children}</RunsContext.Provider>
}
