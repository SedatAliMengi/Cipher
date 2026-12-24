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
  // When the running job started, in milliseconds
  startedAt: number
  error: string | null
  // The person pressed Stop, so `error` isn't a failure
  stopped: boolean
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
  const [mode, setMode] = useState<Mode>('student-summary')
  const [options, setOptions] = useState<ProcessOptions>({ amount: 'normal', review: true, extras: true, content: 'auto', thorough: false, readVisuals: false })
  const [running, setRunning] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [startedAt, setStartedAt] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [stopped, setStopped] = useState(false)
  const stopPressed = useRef(false)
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
    stopPressed.current = false
    setProgress(null)
    setStartedAt(Date.now())
    const unsubscribe = window.cipher.onProgress(setProgress)
    try {
      const run = await window.cipher.process(sources, mode, options)
      // Files a stopped batch never got to stay ready for the next job. They are always the last ones.
      setSources(run.skipped ? sources.slice(-run.skipped) : [])
      await refresh()
      // Open the result only if the person is still waiting on the New screen
      if (screen.current === 'new') go({ screen: 'run', id: run.id })
      else toast(`"${run.title}" is ready`, { label: 'Open', run: () => go({ screen: 'run', id: run.id }) })
      if (run.skipped) toast(run.skipped === 1 ? "1 file wasn't done and is still in New" : `${run.skipped} files weren't done and are still in New`)
    } catch (err) {
      setError(errorMessage(err))
      setStopped(stopPressed.current)
      if (screen.current !== 'new') toast(stopPressed.current ? 'Stopped, nothing was saved' : 'The job failed', { label: 'See why', run: () => go({ screen: 'new' }) })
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
      startedAt,
      error,
      stopped,
      clearError: () => setError(null),
      start,
      stop: () => {
        stopPressed.current = true
        setStopping(true)
        void window.cipher.stop()
      },
    }),
    [sources, mode, options, running, stopping, progress, startedAt, error, stopped, start]
  )

  return <JobContext.Provider value={value}>{children}</JobContext.Provider>
}
