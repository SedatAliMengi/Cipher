import { useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { DOWNLOADS, type DownloadFormat } from '../../electron/downloads'
import type { DocumentMode, RunSummary } from '../../electron/types'
import { ONLINE } from '../lib/host'
import { useRuns } from '../state/runs'
import { DownloadIcon } from './icons'
import { Button, IconButton } from './ui'

type Props = {
  run: Pick<RunSummary, 'id' | 'kind' | 'mode' | 'title'>
  // One file of a batch; without it a batch is saved whole, as a ZIP
  item?: number
  variant?: 'primary' | 'button' | 'icon'
  label?: string
}

const STEPS: Record<string, (at: number, count: number) => number> = {
  ArrowDown: (at, count) => (at + 1) % count,
  ArrowUp: (at, count) => (at - 1 + count) % count,
  Home: () => 0,
  End: (_, count) => count - 1,
}

// Below its button and lined up on the right, unless the window has no room there
function place(menu: HTMLElement) {
  const button = menu.previousElementSibling!.getBoundingClientRect()
  const needed = menu.offsetHeight + 14
  menu.dataset.side = needed <= innerHeight - button.bottom ? 'below' : needed <= button.top ? 'above' : 'edge'
  menu.dataset.align = button.right < menu.offsetWidth + 8 ? 'left' : 'right'
}

// A popover sits above everything, so a scrolling list can't cut it off, and the browser closes it on Escape or a click outside
export function DownloadMenu({ run, item, variant = 'button', label = 'Download' }: Props) {
  const { download } = useRuns()
  const id = useId()
  const menu = useRef<HTMLDivElement>(null)
  // The library has a menu in every row, so the choices are only drawn for the ones that were opened
  const [used, setUsed] = useState(false)
  const [saving, setSaving] = useState(false)
  const choices = DOWNLOADS[run.mode as DocumentMode]
  if (!choices) return null

  const items = () => [...(menu.current?.querySelectorAll('button') ?? [])]
  const anchor = `--menu${id.replace(/[^\w-]/g, '')}`

  const save = async (format: DownloadFormat) => {
    menu.current?.hidePopover()
    if (saving) return
    setSaving(true)
    await download(run.id, format, item)
    setSaving(false)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Tab') menu.current?.hidePopover()
    const step = STEPS[e.key]
    if (!step) return
    e.preventDefault()
    const all = items()
    all[step(all.indexOf(document.activeElement as HTMLButtonElement), all.length)]?.focus()
  }

  const trigger = { popoverTarget: id, 'aria-haspopup': 'menu' as const, 'aria-busy': saving, style: { anchorName: anchor } as CSSProperties }
  return (
    <>
      {variant === 'icon' ? (
        <IconButton label={`${label} ${run.title}`} {...trigger}>
          <DownloadIcon size={16} />
        </IconButton>
      ) : (
        <Button variant={variant === 'primary' ? 'primary' : undefined} {...trigger}>
          <DownloadIcon size={16} />
          {saving ? 'Saving…' : label}
        </Button>
      )}
      <div
        ref={menu}
        id={id}
        popover="auto"
        role="menu"
        aria-label={`${label} as`}
        className="menu"
        style={{ positionAnchor: anchor } as CSSProperties}
        onKeyDown={onKeyDown}
        onBeforeToggle={(e) => e.newState === 'open' && setUsed(true)}
        onToggle={(e) => {
          if (e.newState !== 'open') return
          place(e.currentTarget)
          items()[0]?.focus()
        }}
      >
        {used && run.kind === 'batch' && item === undefined && <p className="menu-note">Every file, together in a ZIP</p>}
        {used &&
          choices.map((choice) => (
            <button key={choice.format} type="button" role="menuitem" tabIndex={-1} className="menu-item" onClick={() => void save(choice.format)}>
              <span>{choice.label}</span>
              <span className="menu-hint">{ONLINE && choice.format === 'pdf' ? "Choose 'Save as PDF' in the print window" : choice.hint}</span>
            </button>
          ))}
      </div>
    </>
  )
}
