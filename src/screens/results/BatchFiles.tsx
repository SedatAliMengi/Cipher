import { useEffect, useRef, type KeyboardEvent } from 'react'

// The files of a batch: a list beside the result, or a select above it when the window is narrow
export default function BatchFiles({ names, file, onChoose }: { names: string[]; file: number; onChoose: (file: number) => void }) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    ref.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [file])

  const onKeyDown = (e: KeyboardEvent) => {
    const to = file + (e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0)
    if (to === file || !names[to]) return
    e.preventDefault()
    onChoose(to)
    ref.current?.querySelectorAll('button')[to].focus()
  }

  return (
    <>
      <nav ref={ref} className="res-files" aria-label="Files" onKeyDown={onKeyDown}>
        <ul>
          {names.map((name, i) => (
            <li key={i}>
              <button type="button" aria-current={i === file || undefined} title={name} onClick={() => onChoose(i)}>
                {name}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <label className="res-file-select">
        <span className="visually-hidden">File</span>
        <select className="input" value={file} onChange={(e) => onChoose(Number(e.target.value))}>
          {names.map((name, i) => (
            <option key={i} value={i}>
              {name}
            </option>
          ))}
        </select>
      </label>
    </>
  )
}
