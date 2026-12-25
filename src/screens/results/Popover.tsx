import { useId, type CSSProperties, type ReactNode } from 'react'
import { Button } from '../../components/ui'

// A small panel under its button. The browser closes it on Escape or a click outside.
export default function Popover({ label, children }: { label: string; children: ReactNode }) {
  const id = useId()
  const anchor = `--pop${id.replace(/[^\w-]/g, '')}`
  return (
    <>
      <Button variant="quiet" popoverTarget={id} style={{ anchorName: anchor } as CSSProperties}>
        {label}
      </Button>
      <div id={id} popover="auto" role="dialog" aria-label={label} className="res-pop" style={{ positionAnchor: anchor } as CSSProperties}>
        {children}
      </div>
    </>
  )
}
