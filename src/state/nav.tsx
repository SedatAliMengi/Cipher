import { createContext, useContext } from 'react'

export type Route = { screen: 'new' | 'library' | 'datasets' | 'settings' } | { screen: 'run'; id: string }

export const NavContext = createContext<{ route: Route; go: (route: Route) => void }>({ route: { screen: 'new' }, go: () => {} })
export const useNav = () => useContext(NavContext)
