import { useEffect, useLayoutEffect, useRef } from 'react'

const isField = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el instanceof HTMLInputElement && el.type !== 'checkbox'))

// Space and Enter belong to the button that has the focus
const isTaken = (el: EventTarget | null, key: string) =>
  el instanceof Element && (key === ' ' || key === 'Enter') && !!el.closest('button, a, summary, input')

const REPEATABLE = ['j', 'k', 'ArrowDown', 'ArrowUp']

// Single-key shortcuts for the open screen. They never fire while someone types, or while a dialog, menu or panel is open.
export function useKeys(keys: Record<string, () => void>) {
  const current = useRef(keys)
  // Before the next key can arrive, so fast typing never acts on the previous pair
  useLayoutEffect(() => {
    current.current = keys
  })

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isField(e.target) || isTaken(e.target, e.key) || document.querySelector('dialog[open], :popover-open')) return
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
      // Arrows scroll the text when the person has moved into it
      if (key.startsWith('Arrow') && e.target instanceof Element && e.target.closest('[data-scrolls]')) return
      const action = current.current[key]
      if (!action) return
      e.preventDefault()
      // Holding a key down moves on quickly, but must not check or delete everything on its way
      if (!e.repeat || REPEATABLE.includes(key)) action()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
