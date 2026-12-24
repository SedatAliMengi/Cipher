import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from 'react'

export type Route = { screen: 'new' | 'library' | 'datasets' | 'settings' } | { screen: 'run'; id: string }

export const NavContext = createContext<{ route: Route; go: (route: Route) => void }>({ route: { screen: 'new' }, go: () => {} })
export const useNav = () => useContext(NavContext)

export const routeKey = (route: Route) => (route.screen === 'run' ? route.id : route.screen)

// Top to bottom in the sidebar
const ORDER: Route['screen'][] = ['new', 'library', 'datasets', 'settings']

// The side the next screen comes in from: a run lies to the right of the lists, the other screens above or below each other
export type Side = 'left' | 'right' | 'above' | 'below'
function sideOf(next: Route, before: Route): Side {
  if (next.screen === 'run') return 'right'
  if (before.screen === 'run') return 'left'
  return ORDER.indexOf(next.screen) > ORDER.indexOf(before.screen) ? 'below' : 'above'
}

// Where the person is, and where they were on the screens they left: how far down, and on what the keyboard focus was
export function useNavigation() {
  const [{ route, side }, setPlace] = useState<{ route: Route; side?: Side }>({ route: { screen: 'new' } })
  const content = useRef<HTMLElement>(null)
  const current = useRef(route)
  const left = useRef(new Map<string, { top: number; focus: Element | null }>())

  const go = useCallback((next: Route) => {
    const before = current.current
    if (routeKey(next) === routeKey(before)) return
    if (content.current) left.current.set(routeKey(before), { top: content.current.scrollTop, focus: document.activeElement })
    current.current = next
    setPlace({ route: next, side: sideOf(next, before) })
  }, [])

  const key = routeKey(route)
  useLayoutEffect(() => {
    const main = content.current
    const place = route.screen === 'run' ? undefined : left.current.get(key)
    main?.scrollTo(0, place?.top ?? 0)
    // The button that led here is often gone with its screen
    const active = document.activeElement
    if (active && active !== document.body && active !== main && active.checkVisibility()) return
    const target = place?.focus?.isConnected && main?.contains(place.focus) ? (place.focus as HTMLElement) : main
    target?.focus({ preventScroll: true })
  }, [key, route.screen])

  return { route, side, go, content }
}
