import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Mode, ProcessOptions, Progress, SourceRef } from '../../electron/types'
import { useToast } from '../components/ui'
import { errorMessage } from '../lib/format'
import { useNav } from './nav'
import { useRuns } from './runs'

// The New screen's draft and the running job live here, so both survive moving between screens
type Job = {
  sources: SourceRef[]
  setSources: (update: (current: SourceRef[]) => SourceRef[]) => void
  mode: Mode
  setMode: (mode: Mode) => void
  options: ProcessOptions
  setOptions: (options: ProcessOptions) => void
  running: boolean
  stopping: boolean
  progress: Progress | null
  error: string | null
  clearError: () => void
  start: () => Promise<void>
  stop: () => void
}

const JobContext = createContext<Job | null>(null)

export function useJob(): Job {
  const value = useContext(JobContext)
  if (!value) throw new Error('useJob needs JobProvider')
  return value
}

export function JobProvider({ children }: { children: ReactNode }) {
  const [sources, setSources] = useState<SourceRef[]>([])
  const [mode, setMode] = useState<Mode>('ai-data')
  const [options, setOptions] = useState<ProcessOptions>({ review: true, extras: true, content: 'auto', thorough: false, readVisuals: false })
  const [running, setRunning] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { route, go } = useNav()
  const { refresh } = useRuns()
  const toast = useToast()
  const screen = useRef(route.screen)
  screen.current = route.screen

  useEffect(() => {
    window.cipher
      .getSettings()
      .then((settings) => {
        setMode(settings.defaultMode)
        setOptions(settings.options)
      })
      .catch(() => {})
  }, [])

  const start = useCallback(async () => {
    setRunning(true)
    setStopping(false)
    setError(null)
    setProgress(null)
    const unsubscribe = window.cipher.onProgress(setProgress)
    try {
      const run = await window.cipher.process(sources, mode, options)
      setSources([])
      await refresh()
      // Open the result only if the person is still waiting on the New screen
      if (screen.current === 'new') go({ screen: 'run', id: run.id })
      else toast(`"${run.title}" is ready`, { label: 'Open', run: () => go({ screen: 'run', id: run.id }) })
    } catch (err) {
      setError(errorMessage(err))
      if (screen.current !== 'new') toast('The job failed', { label: 'See why', run: () => go({ screen: 'new' }) })
    } finally {
      unsubscribe()
      setProgress(null)
      setRunning(false)
      setStopping(false)
    }
  }, [sources, mode, options, refresh, go, toast])

  const value = useMemo<Job>(
    () => ({
      sources,
      setSources,
      mode,
      setMode,
      options,
      setOptions,
      running,
      stopping,
      progress,
      error,
      clearError: () => setError(null),
      start,
      stop: () => {
        setStopping(true)
        void window.cipher.stop()
      },
    }),
    [sources, mode, options, running, stopping, progress, error, start]
  )

  return <JobContext.Provider value={value}>{children}</JobContext.Provider>
}
