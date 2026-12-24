import { useEffect, useRef, useState, type RefObject } from 'react'
import { reducedMotion } from '../../components/motion'

export type Heading = { label: string; level: number }

// How far below the top of the window a heading counts as reached
const REACHED = 140

// The heading being read, found among the elements marked data-heading. They are in reading order, so few need measuring.
export function useCurrentHeading(ref: RefObject<HTMLElement | null>): number {
  const [current, setCurrent] = useState(0)
  useEffect(() => {
    let frame = 0
    let atEnd = false
    const update = () => {
      frame = 0
      const all = ref.current?.querySelectorAll<HTMLElement>('[data-heading]')
      if (!all?.length) return
      let [low, high] = [0, all.length - 1]
      while (low < high) {
        const middle = Math.ceil((low + high) / 2)
        if (all[middle].getBoundingClientRect().top <= REACHED) low = middle
        else high = middle - 1
      }
      // The last sections can be too short to ever reach the top
      setCurrent(Number(all[atEnd ? all.length - 1 : low].dataset.heading))
    }
    const onScroll = (e: Event) => {
      const scroller = e.target
      if (!(scroller instanceof HTMLElement) || !scroller.contains(ref.current)) return
      atEnd = scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight > scroller.scrollHeight - 4
      frame ||= requestAnimationFrame(update)
    }
    // Scroll events don't bubble, and which element scrolls is up to the app around this page
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true })
      cancelAnimationFrame(frame)
    }
  }, [ref])
  return current
}

export function goToHeading(heading: HTMLElement) {
  // Sliding past many pages takes long and shows nothing
  const near = Math.abs(heading.getBoundingClientRect().top) < innerHeight * 3
  heading.scrollIntoView({ behavior: near && !reducedMotion() ? 'smooth' : 'instant' })
  heading.focus({ preventScroll: true })
}

// Beside the text when there is room, and a select above it when there isn't
export default function Outline({ headings, current, onJump }: { headings: Heading[]; current: number; onJump: (index: number) => void }) {
  const top = Math.min(...headings.map((h) => h.level))
  const nav = useRef<HTMLElement>(null)
  // A long outline follows along. Only its own scroll position may change, never the page's.
  useEffect(() => {
    const item = nav.current?.querySelector<HTMLElement>('[aria-current]')
    if (!nav.current || !item) return
    const at = item.offsetTop - nav.current.scrollTop
    if (at < 0 || at > nav.current.clientHeight - item.offsetHeight) nav.current.scrollTop = item.offsetTop - nav.current.clientHeight / 2
  }, [current])
  return (
    <>
      <nav ref={nav} className="res-outline" aria-label="Sections">
        <ul>
          {headings.map((h, i) => (
            <li key={i}>
              <button type="button" title={h.label} aria-current={i === current || undefined} style={{ paddingLeft: 14 + Math.min(h.level - top, 3) * 12 }} onClick={() => onJump(i)}>
                {h.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <label className="res-jump">
        <span>Section</span>
        <select className="input" value={current} onChange={(e) => onJump(Number(e.target.value))}>
          {headings.map((h, i) => (
            <option key={i} value={i}>
              {h.label}
            </option>
          ))}
        </select>
      </label>
    </>
  )
}
