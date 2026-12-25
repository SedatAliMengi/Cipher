import { useState } from 'react'

// Progress that is remembered on this computer. What was saved may be old or damaged, so `read` has to accept anything.
export function useStored<T>(key: string, read: (saved: unknown) => T): [T, (next: T) => void] {
  const [value, setValue] = useState(() => {
    try {
      return read(JSON.parse(localStorage.getItem(key) ?? 'null'))
    } catch {
      return read(null)
    }
  })
  const save = (next: T) => {
    setValue(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      // Full or blocked: the page works on without remembering
    }
  }
  return [value, save]
}

// Whole numbers from 0 up to `count`, each once
export const positions = (value: unknown, count: number): number[] =>
  Array.isArray(value) ? [...new Set(value)].filter((n): n is number => Number.isInteger(n) && n >= 0 && n < count) : []
