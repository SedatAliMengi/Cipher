import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Run } from '../../../electron/types'
import { EditIcon } from '../../components/icons'
import { KindGlyph } from '../../components/KindGlyph'
import { IconButton } from '../../components/ui'
import { formatCost, formatDate, modeLabel, plural } from '../../lib/format'
import { list } from './doc'
import Popover from './Popover'
import RenameDialog from './RenameDialog'

export default function PageHead({ run, title, about }: { run: Run; title: string; about: string }) {
  const [renaming, setRenaming] = useState(false)
  const sources = list(run.sources)
  const from = sources.length > 1 ? `${sources[0]} and ${plural(sources.length - 1, 'more file')}` : sources[0]
  return (
    <header className="res-head">
      <p className="res-kind">
        <KindGlyph mode={run.mode} size={24} />
        <strong>{modeLabel(run.mode)}</strong>
        {from && <span>from {from}</span>}
        {about && <span>{about}</span>}
      </p>
      <Title title={title}>
        <IconButton label="Rename" onClick={() => setRenaming(true)}>
          <EditIcon />
        </IconButton>
      </Title>
      {renaming && <RenameDialog run={{ id: run.id, title }} onClose={() => setRenaming(false)} />}
    </header>
  )
}

// The stroke runs under the last line of the title, wherever that ends
function Title({ title, children }: { title: string; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const box = heading.current?.parentElement
    if (!box) return
    const measure = () => {
      const lines = heading.current?.getClientRects()
      if (lines?.length) setWidth(lines[lines.length - 1].width)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    return () => observer.disconnect()
  }, [title])
  return (
    <div className="res-title">
      <h1 ref={heading}>{title}</h1>
      {children}
      {width > 0 && <span className="stroke" aria-hidden="true" style={{ width }} />}
    </div>
  )
}

// Good to be able to look up, but not what the page is for
export function Details({ run, children }: { run: Run; children: ReactNode }) {
  const sources = list(run.sources)
  const note = typeof run.note === 'string' ? run.note.replace(/^Read as:\s*/, '') : ''
  const facts: [string, string][] = [
    ['Created', formatDate(run.createdAt)],
    ['Read as', note],
    ['Cost', typeof run.costUsd === 'number' ? formatCost(run.costUsd) : ''],
  ]
  return (
    <Popover label="Details">
      <dl className="res-facts">
        {facts
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        {sources.length > 0 && (
          <div>
            <dt>{sources.length === 1 ? 'Made from' : `Made from ${sources.length} files`}</dt>
            <dd>
              <ul>
                {sources.map((source, i) => (
                  <li key={i}>{source}</li>
                ))}
              </ul>
            </dd>
          </div>
        )}
      </dl>
      {children}
    </Popover>
  )
}
