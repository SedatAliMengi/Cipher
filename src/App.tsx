import { Activity, useMemo, useRef, type CSSProperties, type ReactNode } from 'react'
import { ErrorBoundary } from './components/ErrorBoundary'
import { DatasetIcon, LibraryIcon, PlusIcon, SettingsIcon } from './components/icons'
import { useSlidingMark } from './components/motion'
import { ProgressBar, ToastProvider } from './components/ui'
import { isDatasetKind, modeInk } from './lib/format'
import DatasetsScreen from './screens/DatasetsScreen'
import LibraryScreen from './screens/LibraryScreen'
import NewScreen from './screens/NewScreen'
import RunScreen from './screens/RunScreen'
import SettingsScreen from './screens/SettingsScreen'
import { JobProvider, useJob } from './state/job'
import { NavContext, routeKey, useNav, useNavigation, type Route } from './state/nav'
import { RunsProvider, useRuns } from './state/runs'

const NAV = [
  { screen: 'new', label: 'New', Icon: PlusIcon },
  { screen: 'library', label: 'Library', Icon: LibraryIcon },
  { screen: 'datasets', label: 'Datasets', Icon: DatasetIcon },
  { screen: 'settings', label: 'Settings', Icon: SettingsIcon },
] as const

function Sidebar() {
  const { route, go } = useNav()
  const { runs, showDatasets } = useRuns()
  const nav = useRef<HTMLElement>(null)

  // An open run belongs to Datasets or Library, depending on what it is
  const openRun = route.screen === 'run' ? runs?.find((r) => r.id === route.id) : undefined
  const current = route.screen === 'run' ? (openRun && isDatasetKind(openRun.kind) ? 'datasets' : 'library') : route.screen
  const counts: Partial<Record<Route['screen'], number>> = {
    library: runs?.length,
    datasets: runs?.filter((r) => isDatasetKind(r.kind)).length,
  }
  useSlidingMark(nav, '[aria-current="page"]', current)

  return (
    <aside className="sidebar">
      <p className="wordmark" aria-label="Cipher">
        Ci<span className="inked">pher</span>
      </p>
      <nav className="nav" aria-label="Main" ref={nav}>
        {NAV.filter(({ screen }) => screen !== 'datasets' || showDatasets || current === 'datasets').map(({ screen, label, Icon }) => (
          <button key={screen} type="button" className="nav-item" aria-current={current === screen ? 'page' : undefined} onClick={() => go({ screen })}>
            <span className="mark" />
            <Icon />
            {label}
            {counts[screen] ? <span className="nav-count">{counts[screen]?.toLocaleString('en-US')}</span> : null}
          </button>
        ))}
      </nav>
      <JobChip />
    </aside>
  )
}

// The running job, for when the person is on another screen
function JobChip() {
  const { route, go } = useNav()
  const { running, stopping, progress, mode } = useJob()
  if (!running || route.screen === 'new') return null
  return (
    <button type="button" className="job-chip" style={{ '--ink': modeInk(mode) } as CSSProperties} onClick={() => go({ screen: 'new' })}>
      <span className="job-chip-label">{stopping ? 'Stopping…' : (progress?.label ?? 'Starting…')}</span>
      <ProgressBar done={progress?.done ?? 0} total={progress?.total ?? 1} label="Job progress" />
    </button>
  )
}

const Screen = ({ children }: { children: ReactNode }) => (
  <div className="screen">
    <ErrorBoundary>{children}</ErrorBoundary>
  </div>
)

export default function App() {
  const { route, side, go, content } = useNavigation()
  const nav = useMemo(() => ({ route, go }), [route, go])

  return (
    <NavContext.Provider value={nav}>
      <ToastProvider>
        <RunsProvider>
          <JobProvider>
            <div className="shell">
              <Sidebar />
              <main className="content" ref={content} tabIndex={-1} data-side={side}>
                {/* Stays alive while hidden, so a long library opens at once, with its search and scroll position as they were */}
                <Activity mode={route.screen === 'library' ? 'visible' : 'hidden'}>
                  <Screen>
                    <LibraryScreen />
                  </Screen>
                </Activity>
                {route.screen !== 'library' && (
                  <Screen key={routeKey(route)}>
                    {route.screen === 'new' && <NewScreen />}
                    {route.screen === 'datasets' && <DatasetsScreen />}
                    {route.screen === 'settings' && <SettingsScreen />}
                    {route.screen === 'run' && <RunScreen id={route.id} />}
                  </Screen>
                )}
              </main>
            </div>
          </JobProvider>
        </RunsProvider>
      </ToastProvider>
    </NavContext.Provider>
  )
}
