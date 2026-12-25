import { Activity, useId, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { ErrorBoundary } from '../src/components/ErrorBoundary'
import { LibraryIcon, PlusIcon, SettingsIcon } from '../src/components/icons'
import { useSlidingMark } from '../src/components/motion'
import { Button, EmptyState, Notice, ProgressBar, useToast } from '../src/components/ui'
import { modeInk, plural } from '../src/lib/format'
import LibraryScreen from '../src/screens/LibraryScreen'
import NewScreen from '../src/screens/NewScreen'
import RunScreen from '../src/screens/RunScreen'
import { useJob } from '../src/state/job'
import { useNav } from '../src/state/nav'
import { useRuns } from '../src/state/runs'
import Admin from './admin/Admin'
import { SELLING } from './config'
import { leftToday, PLANS, signOut, useAccount, usePerDay } from './demo/account'
import { closedReason, useSite } from './demo/site'
import { Link, useRouter, type Side } from './router'
import { ReportButton } from './Report'
import { ResultFoot } from './ResultFoot'
import SettingsPage from './SettingsPage'
import { UsageIcon, Wordmark } from './parts'
import Usage from './Usage'
import { PlansPage } from './Plans'

const NAV = [
  { to: '/new', label: 'New', Icon: PlusIcon },
  { to: '/library', label: 'Library', Icon: LibraryIcon },
  // On a phone only; a wide window has the meter for this
  { to: '/usage', label: 'Usage', Icon: UsageIcon },
  { to: '/settings', label: 'Settings', Icon: SettingsIcon },
]

function Sidebar() {
  const { path } = useRouter()
  const { runs } = useRuns()
  const nav = useRef<HTMLElement>(null)
  const current = path.startsWith('/result/') ? '/library' : path
  useSlidingMark(nav, '[aria-current="page"]', current)
  return (
    <aside className="sidebar">
      <Wordmark />
      <nav className="nav" aria-label="Main" ref={nav}>
        {NAV.map(({ to, label, Icon }) => (
          <Link key={to} to={to} className="nav-item" aria-current={current === to ? 'page' : undefined}>
            <span className="mark" />
            <Icon />
            {label}
            {to === '/library' && runs?.length ? <span className="nav-count">{runs.length}</span> : null}
          </Link>
        ))}
      </nav>
      <Meter current={current === '/usage'} />
      <div className="side-foot">
        <JobChip />
        {SELLING && <PlanCard current={current === '/plans'} />}
        <LegalLinks />
      </div>
    </aside>
  )
}

function Meter({ current }: { current: boolean }) {
  const { person, today } = useAccount()
  const perDay = usePerDay()
  const used = person ? Math.min(today.length, perDay) : 0
  return (
    <Link to="/usage" className="meter" aria-current={current ? 'page' : undefined}>
      <span className="meter-row">
        <strong>Usage</strong>
        <span>
          {used} of {perDay}
        </span>
      </span>
      <ProgressBar done={used} total={perDay} label="Results used today" />
      <span className="meter-note">{person ? `${perDay - used} left today` : 'free results a day'}</span>
    </Link>
  )
}

function PlanCard({ current }: { current: boolean }) {
  const { plan } = useAccount()
  return (
    <Link to="/plans" className="plan-card" aria-current={current ? 'page' : undefined}>
      <strong>{plan === 'free' ? 'Need more?' : 'Plus plan'}</strong>
      <span>{plan === 'free' ? `Plus has ${PLANS.plus.perDay} results a day` : 'See or change your plan'}</span>
    </Link>
  )
}

export function LegalLinks() {
  return (
    <p className="legal-links">
      <Link to="/privacy">Privacy</Link>
      <Link to="/cookies">Cookies</Link>
      <Link to="/terms">Terms</Link>
      <ReportButton />
    </p>
  )
}

// The running job, for when the person is on another page
function JobChip() {
  const { path, navigate } = useRouter()
  const { running, stopping, progress, mode } = useJob()
  if (!running || path === '/new') return null
  return (
    <button type="button" className="job-chip" style={{ '--ink': modeInk(mode) } as CSSProperties} onClick={() => navigate('/new')}>
      <span className="job-chip-label">{stopping ? 'Stopping…' : (progress?.label ?? 'Starting…')}</span>
      <ProgressBar done={progress?.done ?? 0} total={progress?.total ?? 1} label="Job progress" />
    </button>
  )
}

function AccountMenu() {
  const { person, plan } = useAccount()
  const { path, navigate } = useRouter()
  const id = useId()
  const menu = useRef<HTMLDivElement>(null)
  if (!person) return <Button onClick={() => navigate(`/signin?next=${encodeURIComponent(path)}`)}>Sign in</Button>

  const anchor = `--account${id.replace(/[^\w-]/g, '')}`
  const go = (action: () => void) => () => {
    menu.current?.hidePopover()
    action()
  }
  return (
    <>
      <button type="button" className="avatar" popoverTarget={id} aria-label={`Account of ${person.name}`} style={{ anchorName: anchor } as CSSProperties}>
        {person.name.slice(0, 1).toUpperCase()}
      </button>
      <div ref={menu} id={id} popover="auto" className="menu account-menu" style={{ positionAnchor: anchor } as CSSProperties}>
        <p className="menu-note">
          <strong>{person.name}</strong>
          {person.email}
        </p>
        {SELLING && (
          <button type="button" className="menu-item" onClick={go(() => navigate('/plans'))}>
            {PLANS[plan].name} plan
          </button>
        )}
        <button type="button" className="menu-item" onClick={go(() => navigate('/settings'))}>
          Settings
        </button>
        {/* On the real site only the owner gets this */}
        <button type="button" className="menu-item" onClick={go(() => navigate('/admin'))}>
          Admin
        </button>
        <button type="button" className="menu-item" onClick={go(signOut)}>
          Sign out
        </button>
      </div>
    </>
  )
}

export function NeedsAccount({ title, children }: { title: string; children: ReactNode }) {
  const { path, navigate } = useRouter()
  return (
    <div className="page">
      <EmptyState
        title={title}
        action={
          <Button variant="primary" onClick={() => navigate(`/signin?next=${encodeURIComponent(path)}`)}>
            Sign in
          </Button>
        }
      >
        {children}
      </EmptyState>
    </div>
  )
}

// While nothing new can be made. Clean text needs no Claude, but a pause is for everything.
function Closed() {
  const reason = closedReason(useSite())
  return reason ? (
    <div className="closed">
      <Notice>{reason}</Notice>
    </div>
  ) : null
}

const Screen = ({ children }: { children: ReactNode }) => (
  <div className="screen">
    <ErrorBoundary>{children}</ErrorBoundary>
  </div>
)

export default function Shell({ side }: { side?: Side }) {
  const { path, navigate } = useRouter()
  const { route } = useNav()
  const { person, plan } = useAccount()
  const { sources, mode } = useJob()
  const toast = useToast()
  const content = useRef<HTMLElement>(null)
  const tops = useRef(new Map<string, number>())
  const library = path === '/library' && !!person

  // Back to where the person was on that page
  useLayoutEffect(() => {
    const main = content.current
    main?.scrollTo(0, tops.current.get(path) ?? 0)
    if (side) main?.focus({ preventScroll: true })
  }, [path, side])

  const mayStart = () => {
    if (!person) {
      navigate('/signin?next=/new')
      return false
    }
    const left = leftToday()
    const { files } = PLANS[plan]
    const problem =
      closedReason() ??
      (mode === 'plain-text' ? null : sources.length > files ? `You can add up to ${plural(files, 'file')} at once` : sources.length > left ? (left ? `You have ${plural(left, 'result')} left today` : "You've used today's results. New ones are ready at midnight.") : null)
    if (problem) toast(problem)
    return !problem
  }

  return (
    <div className="shell">
      <Sidebar />
      <div className="stage">
        <header className="topbar">
          <Wordmark />
          <AccountMenu />
        </header>
        <main
          className="content"
          ref={content}
          tabIndex={-1}
          data-side={side}
          onScroll={(e) => {
            if (!path.startsWith('/result/')) tops.current.set(path, e.currentTarget.scrollTop)
          }}
        >
          <Activity mode={library ? 'visible' : 'hidden'}>
            <Screen>
              <LibraryScreen />
            </Screen>
          </Activity>
          {!library && (
            <Screen key={path}>
              {path === '/new' && (
                <>
                  <Closed />
                  <NewScreen mayStart={mayStart} />
                </>
              )}
              {path === '/library' && <NeedsAccount title="Sign in to see your library">Everything you make is saved in your account, so you can open it on any device.</NeedsAccount>}
              {path === '/usage' && <Usage />}
              {path === '/settings' && <SettingsPage />}
              {path === '/plans' && <PlansPage />}
              {path === '/admin' && (person ? <Admin /> : <NeedsAccount title="Sign in to see this page">It's only for the person who runs Cipher.</NeedsAccount>)}
              {route.screen === 'run' && (
                <>
                  {route.id.startsWith('run-') && <p className="example-note">Example text. This preview doesn't read your documents yet, so every result is about city bikes.</p>}
                  <RunScreen id={route.id} />
                  {person && <ResultFoot id={route.id} />}
                </>
              )}
            </Screen>
          )}
        </main>
      </div>
    </div>
  )
}
