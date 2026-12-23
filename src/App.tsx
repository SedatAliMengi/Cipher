import { useEffect, useMemo, useRef, useState } from 'react'
import { ErrorBoundary } from './components/ErrorBoundary'
import { DatasetIcon, LibraryIcon, PlusIcon, SettingsIcon } from './components/icons'
import { ProgressBar, ToastProvider } from './components/ui'
import { isDatasetKind } from './lib/format'
import DatasetsScreen from './screens/DatasetsScreen'
import LibraryScreen from './screens/LibraryScreen'
import NewScreen from './screens/NewScreen'
import RunScreen from './screens/RunScreen'
import SettingsScreen from './screens/SettingsScreen'
import { JobProvider, useJob } from './state/job'
import { NavContext, useNav, type Route } from './state/nav'
import { RunsProvider, useRuns } from './state/runs'

const NAV = [
  { screen: 'new', label: 'New', Icon: PlusIcon },
  { screen: 'library', label: 'Library', Icon: LibraryIcon },
  { screen: 'datasets', label: 'Datasets', Icon: DatasetIcon },
  { screen: 'settings', label: 'Settings', Icon: SettingsIcon },
] as const

function Sidebar() {
  const { route, go } = useNav()
  const { runs } = useRuns()
  const { running, progress } = useJob()

  // An open run belongs to Datasets or Library, depending on what it is
  const openRun = route.screen === 'run' ? runs?.find((r) => r.id === route.id) : undefined
  const current = route.screen === 'run' ? (openRun && isDatasetKind(openRun.kind) ? 'datasets' : 'library') : route.screen
  const counts: Partial<Record<Route['screen'], number>> = {
    library: runs?.length,
    datasets: runs?.filter((r) => isDatasetKind(r.kind)).length,
  }

  return (
    <aside className="sidebar">
      <p className="wordmark" aria-label="Cipher">
        Ci<mark>pher</mark>
      </p>
      <nav className="nav" aria-label="Main">
        {NAV.map(({ screen, label, Icon }) => (
          <button key={screen} type="button" className="nav-item" aria-current={current === screen ? 'page' : undefined} onClick={() => go({ screen })}>
            <Icon />
            {label}
            {counts[screen] ? <span className="nav-count">{counts[screen]}</span> : null}
          </button>
        ))}
      </nav>
      {running && (
        <div className="sidebar-foot">
          <button type="button" className="job-chip" onClick={() => go({ screen: 'new' })}>
            <span className="job-chip-label">{progress?.label ?? 'Starting…'}</span>
            <ProgressBar done={progress?.done ?? 0} total={progress?.total ?? 1} label="Job progress" />
          </button>
        </div>
      )}
    </aside>
  )
}

function Content() {
  const { route } = useNav()
  const ref = useRef<HTMLElement>(null)
  const key = route.screen === 'run' ? route.id : route.screen
  // Braces matter: newer Chromium returns a promise from scrollTo, which React would take for a cleanup function
  useEffect(() => {
    ref.current?.scrollTo(0, 0)
  }, [key])

  return (
    <main className="content" ref={ref}>
      <ErrorBoundary key={key}>
        {route.screen === 'new' && <NewScreen />}
        {route.screen === 'library' && <LibraryScreen />}
        {route.screen === 'datasets' && <DatasetsScreen />}
        {route.screen === 'settings' && <SettingsScreen />}
        {route.screen === 'run' && <RunScreen key={route.id} id={route.id} />}
      </ErrorBoundary>
    </main>
  )
}

export default function App() {
  const [route, go] = useState<Route>({ screen: 'new' })
  const nav = useMemo(() => ({ route, go }), [route])

  return (
    <NavContext.Provider value={nav}>
      <ToastProvider>
        <RunsProvider>
          <JobProvider>
            <div className="shell">
              <Sidebar />
              <Content />
            </div>
          </JobProvider>
        </RunsProvider>
      </ToastProvider>
    </NavContext.Provider>
  )
}
