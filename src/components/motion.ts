import { useLayoutEffect, useRef, type RefObject } from 'react'

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// Every item has its own .mark and CSS shows only the chosen one's. When the choice changes, the new mark starts where the
// old one is right now, so it slides over, also when it was still on its way.
export function useSlidingMark(container: RefObject<HTMLElement | null>, chosen: string, value: string) {
  const last = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const mark = container.current?.querySelector<HTMLElement>(`${chosen} .mark`) ?? null
    const from = last.current?.isConnected ? last.current.getBoundingClientRect() : null
    const changed = mark !== last.current
    last.current = mark
    if (!mark || !changed || !from?.width || reducedMotion()) return
    const to = mark.getBoundingClientRect()
    mark.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scaleX(${from.width / to.width})` }, { transform: 'none' }], {
      duration: 260,
      easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
    })
  }, [container, chosen, value])
}
