import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { DownloadFormat } from '../../electron/downloads'
import type { RunSummary } from '../../electron/types'
import { useToast } from '../components/ui'
import { errorMessage, isDatasetKind, TRAINING_DATA } from '../lib/format'
import { useNav } from './nav'

type Runs = {
  // Newest first; null while loading
  runs: RunSummary[] | null
  error: string | null
  // Whether the Datasets screen has a purpose: training data is on the shelf, but saved datasets still open
  showDatasets: boolean
  refresh: () => Promise<void>
  // Deletes with an Undo toast, and leaves the run's page if it's open
  remove: (run: RunSummary) => Promise<void>
  rename: (id: string, title: string) => Promise<void>
  // Datasets
  exportZip: (id: string) => Promise<void>
  // Documents; `item` is one file of a batch
  download: (id: string, format: DownloadFormat, item?: number) => Promise<void>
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
  // Read when needed, so moving between screens doesn't redraw every row that uses this
  const open = useRef(route)
  open.current = route

  const refresh = useCallback(async () => {
    try {
      const fresh = await window.cipher.listRuns()
      // Unchanged runs stay the same object, so a long list redraws only the rows that changed
      setRuns((current) => {
        const known = new Map(current?.map((run) => [run.id, run]))
        return fresh.map((run) => (known.get(run.id)?.updatedAt === run.updatedAt ? known.get(run.id)! : run))
      })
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
    // Asks where to save (nothing happens when the person cancels) and says what the file is called
    const save = async (action: () => Promise<{ success: boolean; filePath?: string }>) => {
      try {
        const { success, filePath } = await action()
        if (!success) return
        const showInFolder = () => void window.cipher.showLastDownload().catch((err) => toast(errorMessage(err)))
        toast(`Saved as ${filePath?.split(/[\\/]/).pop()}`, { label: 'Show in folder', run: showInFolder })
      } catch (err) {
        toast(errorMessage(err))
      }
    }
    return {
      runs,
      error,
      showDatasets: TRAINING_DATA || !!runs?.some((run) => isDatasetKind(run.kind)),
      refresh,
      rename: (id, title) => act(() => window.cipher.renameRun(id, title)),
      remove: (run) =>
        act(async () => {
          await window.cipher.deleteRun(run.id)
          if (open.current.screen === 'run' && open.current.id === run.id) go({ screen: isDatasetKind(run.kind) ? 'datasets' : 'library' })
          toast(`Deleted "${run.title}"`, { label: 'Undo', run: () => void act(() => window.cipher.restoreRun(run.id)) })
        }),
      exportZip: (id) => save(() => window.cipher.exportRun(id)),
      download: (id, format, item) => save(() => window.cipher.downloadRun(id, format, item)),
    }
  }, [runs, error, refresh, go, toast])

  return <RunsContext.Provider value={value}>{children}</RunsContext.Provider>
}
