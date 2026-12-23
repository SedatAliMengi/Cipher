import { useEffect, useState } from 'react'
import type { Estimate, Mode, ProcessOptions, SourceRef } from '../../../electron/types'

// The expected cost of the draft. The last answer stays while a new one is worked out, so nothing jumps.
export function useEstimate(sources: SourceRef[], mode: Mode, options: ProcessOptions) {
  const [estimate, setEstimate] = useState<Estimate | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!sources.length) {
      setEstimate(null)
      return
    }
    let stale = false
    setLoading(true)
    const timer = setTimeout(async () => {
      const result = await window.cipher.estimate(sources, mode, options).catch(() => ({ costUsd: null, notes: [] }))
      if (stale) return
      setEstimate(result)
      setLoading(false)
    }, 300)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [sources, mode, options])

  return { estimate, loading }
}
