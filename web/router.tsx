import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type AnchorHTMLAttributes } from 'react'
import { flushSync } from 'react-dom'
import { reducedMotion } from '../src/components/motion'
import { SELLING } from './config'

type Place = { path: string; search: string }
type Router = Place & { navigate: (to: string) => void }

const RouterContext = createContext<Router>({ path: '/', search: '', navigate: () => {} })
export const useRouter = () => useContext(RouterContext)
export const RouterProvider = RouterContext.Provider

// Top to bottom in the sidebar. These share one frame, so only the part beside the sidebar moves between them.
const APP = ['/new', '/library', '/usage', '/settings', ...(SELLING ? ['/plans'] : []), '/admin']
export const inApp = (path: string) => APP.includes(path) || path.startsWith('/result/')

export type Side = 'left' | 'right' | 'above' | 'below'
function sideOf(next: string, before: string): Side {
  if (next.startsWith('/result/')) return 'right'
  if (before.startsWith('/result/')) return 'left'
  return APP.indexOf(next) > APP.indexOf(before) ? 'below' : 'above'
}

const here = (): Place => ({ path: location.pathname.replace(/(.)\/$/, '$1'), search: location.search })

export function useRouting(): { router: Router; side?: Side } {
  const [{ place, side }, setState] = useState<{ place: Place; side?: Side }>(() => ({ place: here() }))
  const current = useRef(place)

  const show = useCallback(() => {
    const next = here()
    const before = current.current
    if (next.path === before.path && next.search === before.search) return
    current.current = next
    const both = inApp(next.path) && inApp(before.path)
    const update = () => setState({ place: next, side: both ? sideOf(next.path, before.path) : undefined })
    // Between two whole pages the browser fades one into the other, and the wordmark travels to its new place
    if (both || next.path === before.path || reducedMotion() || !document.startViewTransition) update()
    // Going on before a change has finished cuts it short, which the browser reports as an error
    else document.startViewTransition(() => flushSync(update)).ready.catch(() => {})
  }, [])

  useEffect(() => {
    window.addEventListener('popstate', show)
    return () => window.removeEventListener('popstate', show)
  }, [show])

  const navigate = useCallback(
    (to: string) => {
      if (to !== location.pathname + location.search) history.pushState(null, '', to)
      show()
    },
    [show]
  )
  const router = useMemo(() => ({ ...place, navigate }), [place, navigate])
  return { router, side }
}

// A real link, so it can be opened in a new tab
export function Link({ to, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) {
  const { navigate } = useRouter()
  return (
    <a
      href={to}
      onClick={(e) => {
        onClick?.(e)
        if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        navigate(to)
      }}
      {...rest}
    />
  )
}
