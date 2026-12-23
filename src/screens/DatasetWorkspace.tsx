import { useMemo, useRef, useState } from 'react'
import type { DatasetRun } from '../../electron/types'
import { CloseIcon, DownloadIcon, EditIcon, TrashIcon } from '../components/icons'
import { Button, IconButton, Notice, Segmented } from '../components/ui'
import { formatCost, plural } from '../lib/format'
import { useRuns } from '../state/runs'
import './dataset/dataset.css'
import PairsView from './dataset/PairsView'
import ReadingView from './dataset/ReadingView'
import { usePairs, type Row } from './dataset/usePairs'

type View = 'pairs' | 'conversations' | 'chunks'

export default function DatasetWorkspace({ initial }: { initial: DatasetRun }) {
  const { run, rows, edit } = usePairs(initial)
  const { runs, remove, exportZip } = useRuns()
  const [view, setView] = useState<View>('pairs')
  // Only pairs can change, so the rest is read once
  const { chunks, conversations } = useMemo(() => {
    const { data } = initial
    return { chunks: data.chunks, conversations: Array.isArray(data.conversations) ? data.conversations : [...data.conversations.train, ...data.conversations.validation] }
  }, [initial])

  // The list holds the newest title after a rename
  const summary = runs?.find((r) => r.id === run.id)
  const title = summary?.title ?? run.title
  const facts = useMemo(() => describe(run, rows), [run, rows])

  const views: { value: View; label: string }[] = [
    { value: 'pairs', label: 'Pairs' },
    ...(conversations.length ? [{ value: 'conversations' as const, label: 'Conversations' }] : []),
    ...(chunks.length ? [{ value: 'chunks' as const, label: 'Search chunks' }] : []),
  ]

  return (
    <div className="ds-workspace">
      <header className="ds-head">
        <div className="ds-title-row">
          <Title id={run.id} title={title} />
          <Button small onClick={() => exportZip(run.id)}>
            <DownloadIcon size={15} />
            Export ZIP
          </Button>
          <IconButton label="Delete dataset" onClick={() => summary && remove(summary)}>
            <TrashIcon size={17} />
          </IconButton>
        </div>
        <div className="ds-facts-row">
          <p className="ds-facts">{facts}</p>
          {views.length > 1 && <Segmented label="View" value={view} options={views} onChange={setView} />}
        </div>
        <Problems run={run} />
      </header>
      {/* Hidden rather than removed, so a half-finished edit and the place in the list survive a look at the chunks */}
      <div className="ds-view" hidden={view !== 'pairs'}>
        <PairsView runId={run.id} active={view === 'pairs'} rows={rows} chunks={chunks} edit={edit} />
      </div>
      {view === 'conversations' && <ReadingView key="conversations" kind="conversations" items={conversations} />}
      {view === 'chunks' && <ReadingView key="chunks" kind="chunks" items={chunks} />}
    </div>
  )
}

function Title({ id, title }: { id: string; title: string }) {
  const { rename } = useRuns()
  const [draft, setDraft] = useState<string | null>(null)
  // Pressing Escape removes the field, which would otherwise count as leaving it and save
  const cancelled = useRef(false)

  if (draft === null) {
    return (
      <div className="ds-title">
        <h1 title={title}>{title}</h1>
        <IconButton
          label="Rename dataset"
          onClick={() => {
            cancelled.current = false
            setDraft(title)
          }}
        >
          <EditIcon size={16} />
        </IconButton>
      </div>
    )
  }
  const save = () => {
    const next = draft.trim()
    if (!cancelled.current && next && next !== title) void rename(id, next)
    cancelled.current = true
    setDraft(null)
  }
  return (
    <form
      className="ds-title"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <input
        className="input"
        aria-label="Dataset name"
        maxLength={120}
        autoFocus
        value={draft}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          cancelled.current = true
          setDraft(null)
        }}
      />
    </form>
  )
}

// The dataset in a sentence or two
function describe(run: DatasetRun, rows: Row[]): string {
  const from = run.sources.length > 2 ? `${run.sources.length} sources` : run.sources.join(' and ')
  const checked = rows.filter((row) => row.pair.checked).length
  const count = (n: number) => n.toLocaleString('en-US')
  const sentences = [`${plural(rows.length, 'pair')}${from && ` from ${from}`}, ${checked === rows.length && checked ? 'all' : checked ? count(checked) : 'none'} checked.`]

  if (run.kind === 'combined') {
    const validation = rows.filter((row) => row.split === 'validation').length
    sentences.push(`${count(rows.length - validation)} for training, ${count(validation)} set aside for validation.`)
    if (run.data.stats.duplicates_removed) sentences.push(`${plural(run.data.stats.duplicates_removed, 'duplicate')} removed.`)
  } else {
    const { unverified, numbers = 0, review, duplicates } = run.data.stats.dropped
    const reasons = [
      unverified && `${count(unverified)} with a quote that isn't in the source`,
      numbers && `${count(numbers)} with a number that isn't in the source`,
      review && `${count(review)} that failed the second check`,
      duplicates && plural(duplicates, 'duplicate'),
    ].filter(Boolean)
    if (reasons.length) sentences.push(`Cipher removed ${reasons.join(', ').replace(/, ([^,]*)$/, ' and $1')}.`)
  }
  if (run.costUsd !== null) sentences.push(`Cost ${formatCost(run.costUsd)}.`)
  return sentences.join(' ')
}

function Problems({ run }: { run: DatasetRun }) {
  const [hidden, setHidden] = useState(false)
  const notes = run.kind === 'ai-data' ? [] : [...run.data.stats.skipped_files.map((f) => ({ ...f, reason: `Left out: ${f.reason}` })), ...run.data.stats.partial_files]
  const warning = run.kind === 'ai-data' ? run.data.warning : ''
  if (hidden || (!warning && !notes.length)) return null
  return (
    <div className="ds-problems">
      <Notice>
        {warning}
        {notes.length > 0 && (
          <details>
            <summary>{plural(notes.length, 'file')} with missing data</summary>
            <ul>
              {notes.map((note, i) => (
                <li key={i}>
                  <strong>{note.file}</strong> {note.reason}
                </li>
              ))}
            </ul>
          </details>
        )}
      </Notice>
      <IconButton label="Hide this warning" onClick={() => setHidden(true)}>
        <CloseIcon size={15} />
      </IconButton>
    </div>
  )
}
