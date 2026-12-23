import { useEffect, useRef } from 'react'
import type { SourceRef } from '../../../electron/types'
import { CloseIcon, FileIcon, LinkIcon } from '../../components/icons'
import { Button, IconButton } from '../../components/ui'
import { countLabel, sourceHint, sourceKey } from './sources'

type Props = {
  sources: SourceRef[]
  locked: boolean
  onRemove: (source: SourceRef) => void
  onRemoveAll: () => void
}

export function SourceList({ sources, locked, onRemove, onRemoveAll }: Props) {
  const list = useRef<HTMLUListElement>(null)
  const removedAt = useRef<number | null>(null)

  // Keeps keyboard users in the list after removing a row
  useEffect(() => {
    if (removedAt.current === null) return
    const buttons = list.current?.querySelectorAll('button')
    buttons?.[Math.min(removedAt.current, buttons.length - 1)]?.focus()
    removedAt.current = null
  }, [sources])

  return (
    <section>
      <div className="new-list-head">
        <h1 className="page-title">{countLabel(sources)}</h1>
        {sources.length > 1 && (
          <Button variant="quiet" small disabled={locked} onClick={onRemoveAll}>
            Remove all
          </Button>
        )}
      </div>
      <ul className="new-list" ref={list}>
        {sources.map((s, i) => (
          <li key={sourceKey(s)} className="new-item" title={sourceKey(s)}>
            {s.kind === 'url' ? <LinkIcon size={16} /> : <FileIcon size={16} />}
            <span className="new-item-name">{s.name}</span>
            <span className="new-item-hint">{sourceHint(s)}</span>
            <IconButton
              label={`Remove ${s.name}`}
              disabled={locked}
              onClick={() => {
                removedAt.current = i
                onRemove(s)
              }}
            >
              <CloseIcon size={15} />
            </IconButton>
          </li>
        ))}
      </ul>
    </section>
  )
}
