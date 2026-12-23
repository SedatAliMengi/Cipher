import { memo, startTransition, useDeferredValue, useEffect, useMemo, useState } from 'react'
import type { RunSummary } from '../../electron/types'
import { DownloadIcon, EditIcon, TrashIcon } from '../components/icons'
import { Button, EmptyState, IconButton, Notice, SearchInput, Segmented } from '../components/ui'
import { formatCost, formatDate, isDatasetKind, modeLabel, plural } from '../lib/format'
import { useNav } from '../state/nav'
import { useRuns } from '../state/runs'
import RenameDialog from './results/RenameDialog'
import './library.css'

type Filter = 'all' | 'datasets' | 'documents'

const FIRST_ROWS = 60

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'datasets', label: 'Datasets' },
  { value: 'documents', label: 'Documents' },
]

// Accents and the Turkish dotless i don't have to be typed to find a title
const searchable = (value: string) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i')

const kindLabel = (run: RunSummary) => (run.origin === 'combined' ? 'Combined dataset' : run.origin === 'imported' ? 'Imported dataset' : modeLabel(run.mode))

function sourceLabel({ sources }: RunSummary) {
  return sources.length > 1 ? `${sources[0]} and ${sources.length - 1} more` : (sources[0] ?? '')
}

function period(iso: string): string {
  const date = new Date(iso)
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return 'Previous 7 days'
  if (days < 30) return 'Previous 30 days'
  return date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}

// Runs arrive newest first, so each period is one unbroken stretch
function byPeriod(runs: RunSummary[]) {
  const groups: { name: string; runs: RunSummary[] }[] = []
  for (const run of runs) {
    const name = period(run.createdAt)
    if (groups[groups.length - 1]?.name === name) groups[groups.length - 1].runs.push(run)
    else groups.push({ name, runs: [run] })
  }
  return groups
}

type RowProps = { run: RunSummary; onRename: (run: RunSummary) => void }

const Row = memo(function Row({ run, onRename }: RowProps) {
  const { go } = useNav()
  const { remove, exportZip } = useRuns()
  return (
    <li className="lib-row">
      {/* Stretched over the whole row by CSS; the actions sit above it */}
      <button type="button" className="lib-open" onClick={() => go({ screen: 'run', id: run.id })}>
        <span className="lib-title">{run.title}</span>
        <span className="lib-source">{sourceLabel(run)}</span>
      </button>
      <div className="lib-kind">
        <span>{kindLabel(run)}</span>
        {run.pairs !== undefined && <span className="lib-detail">{plural(run.pairs, 'pair')}</span>}
        {!!run.failed && <span className="lib-detail lib-failed">{plural(run.failed, 'file')} failed</span>}
      </div>
      <div className="lib-when">
        <span>{formatDate(run.createdAt)}</span>
        {run.costUsd !== null && <span className="lib-detail">{formatCost(run.costUsd)}</span>}
      </div>
      <div className="lib-actions">
        <IconButton label={`Export ${run.title} as ZIP`} onClick={() => exportZip(run.id)}>
          <DownloadIcon size={16} />
        </IconButton>
        <IconButton label={`Rename ${run.title}`} onClick={() => onRename(run)}>
          <EditIcon size={16} />
        </IconButton>
        <IconButton label={`Delete ${run.title}`} onClick={() => remove(run)}>
          <TrashIcon size={16} />
        </IconButton>
      </div>
    </li>
  )
})

export default function LibraryScreen() {
  const { runs, error, refresh } = useRuns()
  const { go } = useNav()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [renaming, setRenaming] = useState<RunSummary | null>(null)
  // A long list opens with its first screenful and fills in the rest without blocking
  const [limit, setLimit] = useState(FIRST_ROWS)
  useEffect(() => startTransition(() => setLimit(Infinity)), [])
  // Typing stays quick even with a long list
  const search = searchable(useDeferredValue(query).trim())

  const indexed = useMemo(() => (runs ?? []).map((run) => ({ run, words: searchable([run.title, ...run.sources].join('\n')) })), [runs])
  const shown = useMemo(
    () => indexed.filter(({ run, words }) => (filter === 'all' || isDatasetKind(run.kind) === (filter === 'datasets')) && words.includes(search)).map((entry) => entry.run),
    [indexed, filter, search]
  )
  const groups = useMemo(() => byPeriod(shown.slice(0, limit)), [shown, limit])
  const narrowed = search !== '' || filter !== 'all'

  return (
    <div className="page lib-page">
      <header className="page-head">
        <div>
          <h1 className="page-title">Library</h1>
          <p className="page-lead">Every finished run, saved on this computer.</p>
        </div>
      </header>

      {error && (
        <div className="lib-error">
          <Notice tone="error">
            <p>Your library couldn't be loaded. {error}</p>
            <Button small onClick={() => void refresh()}>
              Try again
            </Button>
          </Notice>
        </div>
      )}

      {!runs && !error && (
        <p className="lib-loading" role="status">
          Loading your library…
        </p>
      )}

      {runs?.length === 0 && (
        <EmptyState
          title="Nothing saved yet"
          action={
            <Button variant="primary" onClick={() => go({ screen: 'new' })}>
              Add a document
            </Button>
          }
        >
          When a run finishes it is saved here, so you can reopen, rename or export it later.
        </EmptyState>
      )}

      {!!runs?.length && (
        <>
          <div className="lib-tools">
            <SearchInput value={query} onChange={setQuery} placeholder="Search titles and sources" />
            <Segmented label="Show" value={filter} options={FILTERS} onChange={setFilter} />
          </div>
          <p className="lib-count" role="status">
            {narrowed ? `${shown.length.toLocaleString('en-US')} of ${plural(runs.length, 'run')}` : plural(runs.length, 'run')}
          </p>

          {groups.map((group) => (
            <section key={group.runs[0].id} className="lib-group" aria-label={group.name}>
              <h2>{group.name}</h2>
              <ul>
                {group.runs.map((run) => (
                  <Row key={run.id} run={run} onRename={setRenaming} />
                ))}
              </ul>
            </section>
          ))}

          {shown.length === 0 && (
            <div className="lib-none">
              <EmptyState
                title="No runs match"
                action={
                  <Button
                    onClick={() => {
                      setQuery('')
                      setFilter('all')
                    }}
                  >
                    Show all runs
                  </Button>
                }
              >
                {query.trim() ? `Nothing ${filter === 'all' ? '' : `under ${filter} `}has "${query.trim()}" in its title or sources.` : `You have no ${filter} yet.`}
              </EmptyState>
            </div>
          )}
        </>
      )}

      {renaming && <RenameDialog run={renaming} onClose={() => setRenaming(null)} />}
    </div>
  )
}
