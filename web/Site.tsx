import { useEffect, useMemo, useRef, useState } from 'react'
import { ErrorBoundary } from '../src/components/ErrorBoundary'
import { CloseIcon } from '../src/components/icons'
import { IconButton, ToastProvider } from '../src/components/ui'
import { JobProvider } from '../src/state/job'
import { NavContext, type Route } from '../src/state/nav'
import { RunsProvider, useRuns } from '../src/state/runs'
import { useAccount } from './demo/account'
import { record, recordVisit } from './demo/site'
import Landing from './Landing'
import { Cookies, NotFound, Privacy, Terms } from './Legal'
import PublicPage from './PublicPage'
import { pageOf } from './Report'
import { inApp, RouterProvider, useRouting } from './router'
import Shell from './Shell'
import SignIn from './SignIn'

const PUBLIC = {
  '/': { title: '', Page: Landing },
  '/privacy': { title: 'Privacy', Page: Privacy },
  '/cookies': { title: 'Cookies', Page: Cookies },
  '/terms': { title: 'Terms', Page: Terms },
}
const TITLES: Record<string, string> = { '/new': 'New', '/library': 'Library', '/usage': 'Usage', '/settings': 'Settings', '/plans': 'Plans', '/admin': 'Admin', '/signin': 'Sign in' }

// The shared screens know their own five places; every other page counts as "somewhere else"
function routeOf(path: string): Route {
  if (path.startsWith('/result/')) return { screen: 'run', id: decodeURIComponent(path.slice(8)) }
  return { screen: path === '/new' ? 'new' : path === '/library' ? 'library' : 'settings' }
}
const pathOf = (route: Route) => (route.screen === 'run' ? `/result/${encodeURIComponent(route.id)}` : `/${route.screen}`)

// The library belongs to a person, so it changes when someone signs in or out
function LibrarySync() {
  const { person } = useAccount()
  const { refresh } = useRuns()
  const last = useRef(person)
  useEffect(() => {
    if (last.current === person) return
    last.current = person
    void refresh()
  }, [person, refresh])
  return null
}

// Counts opened pages. The admin page itself doesn't count, or looking at the numbers would change them.
let counted = ''
function useCounting(path: string, exists: boolean) {
  const { person } = useAccount()
  useEffect(() => {
    if (path === counted) return
    counted = path
    if (path === '/admin') return
    record({ kind: 'view', page: exists ? pageOf(path) : 'missing' })
    if (person) recordVisit(person.email)
  }, [path, exists, person])
}

function PreviewStrip() {
  const [open, setOpen] = useState(true)
  if (!open) return null
  return (
    <div className="strip">
      <p>Preview on this computer. Sign-in and results are examples, and nothing is sent anywhere.</p>
      <IconButton label="Hide this message" onClick={() => setOpen(false)}>
        <CloseIcon size={14} />
      </IconButton>
    </div>
  )
}

export default function Site() {
  const { router, side } = useRouting()
  const { path, navigate } = router
  const nav = useMemo(() => ({ route: routeOf(path), go: (route: Route) => navigate(pathOf(route)) }), [path, navigate])
  const page = PUBLIC[path as keyof typeof PUBLIC]
  useCounting(path, !!page || inApp(path) || path === '/signin')

  useEffect(() => {
    const title = page?.title ?? TITLES[path] ?? ''
    document.title = title ? `${title} | Cipher` : 'Cipher'
  }, [page, path])

  return (
    <RouterProvider value={router}>
      <NavContext.Provider value={nav}>
        <ToastProvider>
          <RunsProvider>
            {/* Above the pages, so chosen documents and a running job survive signing in */}
            <JobProvider>
              <LibrarySync />
              <div className="site">
                <PreviewStrip />
                <ErrorBoundary>
                  {inApp(path) ? (
                    <Shell side={side} />
                  ) : path === '/signin' ? (
                    <SignIn />
                  ) : (
                    <PublicPage key={path} home={path === '/'}>
                      {page ? <page.Page /> : <NotFound />}
                    </PublicPage>
                  )}
                </ErrorBoundary>
              </div>
            </JobProvider>
          </RunsProvider>
        </ToastProvider>
      </NavContext.Provider>
    </RouterProvider>
  )
}
