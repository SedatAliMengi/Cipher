import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

const OVERSCAN = 6

// Draws only the rows on screen, so 10,000 pairs scroll like 10. Every row has the same height.
export default function VirtualList({ label, count, rowHeight, current, children }: { label: string; count: number; rowHeight: number; current: number; children: (index: number, tabStop: boolean) => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [first, setFirst] = useState(0)
  const [height, setHeight] = useState(0)

  useLayoutEffect(() => {
    const el = ref.current!
    const observer = new ResizeObserver(() => setHeight(el.clientHeight))
    setHeight(el.clientHeight)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Keeps the selected row in view, and the keyboard focus on it when the focus is in the list
  useLayoutEffect(() => {
    const el = ref.current!
    const top = current * rowHeight
    if (current < 0) return
    if (top < el.scrollTop) el.scrollTop = top
    else if (top + rowHeight > el.scrollTop + el.clientHeight) el.scrollTop = top + rowHeight - el.clientHeight
  }, [current, rowHeight, height])
  useEffect(() => {
    if (ref.current?.contains(document.activeElement)) ref.current.querySelector<HTMLElement>('[aria-current="true"]')?.focus({ preventScroll: true })
  }, [current])

  const from = Math.max(0, Math.min(first, count - 1) - OVERSCAN)
  const to = Math.min(count, first + Math.ceil(height / rowHeight) + OVERSCAN)
  // One row takes part in Tab order: the selected one, or the first drawn when it's scrolled away
  const tabStop = current >= from && current < to ? current : from

  return (
    <div className="ds-list" ref={ref} onScroll={(e) => setFirst(Math.floor(e.currentTarget.scrollTop / rowHeight))}>
      <div role="list" aria-label={label} style={{ height: count * rowHeight }}>
        {Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i).map((index) => (
          <div key={index} role="listitem" aria-setsize={count} aria-posinset={index + 1} className="ds-list-row" style={{ height: rowHeight, transform: `translateY(${index * rowHeight}px)` }}>
            {children(index, index === tabStop)}
          </div>
        ))}
      </div>
    </div>
  )
}
