import { useEffect, useRef, useState } from 'react'

// Takes files dropped anywhere in the window while the screen is open; returns true while files are held over it
export function useFileDrop(onDrop: (files: File[]) => void): boolean {
  const [over, setOver] = useState(false)
  const handler = useRef(onDrop)
  handler.current = onDrop

  useEffect(() => {
    // dragenter and dragleave fire for every element crossed, so count them
    let depth = 0
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const listeners = {
      dragenter: (e: DragEvent) => {
        if (!hasFiles(e)) return
        depth++
        setOver(true)
      },
      dragleave: (e: DragEvent) => {
        if (!hasFiles(e)) return
        depth = Math.max(0, depth - 1)
        if (!depth) setOver(false)
      },
      dragover: (e: DragEvent) => {
        if (hasFiles(e)) e.preventDefault()
      },
      drop: (e: DragEvent) => {
        if (!hasFiles(e)) return
        // Otherwise the window would open the file
        e.preventDefault()
        depth = 0
        setOver(false)
        handler.current([...(e.dataTransfer?.files ?? [])])
      },
    }
    for (const [name, fn] of Object.entries(listeners)) window.addEventListener(name, fn as EventListener)
    return () => {
      for (const [name, fn] of Object.entries(listeners)) window.removeEventListener(name, fn as EventListener)
    }
  }, [])

  return over
}
