import { memo, useCallback, useDeferredValue, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { Mode, RunSummary } from '../../electron/types'
import { DownloadMenu } from '../components/DownloadMenu'
import { DownloadIcon, EditIcon, TrashIcon } from '../components/icons'
import { KindGlyph } from '../components/KindGlyph'
import { Button, EmptyState, IconButton, Notice, SearchInput } from '../components/ui'
import { formatCost, formatDate, isDatasetKind, modeInk, modeLabel, MODES, plural } from '../lib/format'
import { ONLINE } from '../lib/host'
import { useNav } from '../state/nav'
import { useRuns } from '../state/runs'
import RenameDialog from './results/RenameDialog'
import './library.css'

type Filter = Mode | 'all'

// Accents and the Turkish dotless i don't have to be typed to find a title
const searchable = (value: string) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i')

const kindLabel = (run: RunSummary) => (run.origin === 'combined' ? 'Combined dataset' : run.origin === 'imported' ? 'Imported dataset' : modeLabel(run.mode))

function sourceLabel({ sources }: RunSummary) {
  return sources.length > 1 ? `${sources[0]} and ${sources.length - 1} more` : (sources[0] ?? '')
}

// One formatter for all: making one for every date takes far longer than using it
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' })

function period(iso: string): string {
  const date = new Date(iso)
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return 'Previous 7 days'
  if (days < 30) return 'Previous 30 days'
  return MONTH.format(date)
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

type RowProps = { run: RunSummary; onOpen: (id: string) => void; onRename: (run: RunSummary) => void }

const Row = memo(function Row({ run, onOpen, onRename }: RowProps) {
  const { remove, exportZip } = useRuns()
  const failed = (run.failed ?? 0) - (run.skipped ?? 0)
  return (
    <li className="lib-row">
      <KindGlyph mode={run.mode} />
      {/* Stretched over the whole row by CSS; the actions sit above it */}
      <button type="button" className="lib-open" onClick={() => onOpen(run.id)}>
        <span className="lib-title">{run.title}</span>
        <span className="lib-source">{sourceLabel(run)}</span>
      </button>
      <div className="lib-kind">
        <span className="lib-name" style={{ color: modeInk(run.mode) }}>
          {kindLabel(run)}
        </span>
        <span className="lib-detail">
          {run.pairs !== undefined && plural(run.pairs, 'question')}
          {run.kind === 'batch' && plural(run.sources.length - (run.failed ?? 0), 'file')}
          {failed > 0 && (
            <>
              , <span className="lib-failed">{failed} failed</span>
            </>
          )}
          {!!run.skipped && `, ${run.skipped} not done`}
        </span>
      </div>
      <div className="lib-when">
        <span>{formatDate(run.createdAt)}</span>
        {typeof run.costUsd === 'number' && <span className="lib-detail">{run.costUsd ? formatCost(run.costUsd) : 'Free'}</span>}
      </div>
      <div className="lib-actions">
        {isDatasetKind(run.kind) ? (
          <IconButton label={`Export ${run.title} as ZIP`} onClick={() => exportZip(run.id)}>
            <DownloadIcon size={16} />
          </IconButton>
        ) : (
          <DownloadMenu run={run} variant="icon" />
        )}
        <IconButton label={`Rename ${run.title}`} onClick={() => onRename(run)}>
          <EditIcon size={16} />
        </IconButton>
        <IconButton
          label={`Delete ${run.title}`}
          onClick={(e) => {
            // Keeps keyboard users in the list
            const rows = [...document.querySelectorAll('.lib-row')]
            const at = rows.indexOf(e.currentTarget.closest('.lib-row')!)
            ;(rows[at + 1] ?? rows[at - 1])?.querySelector<HTMLElement>('.lib-actions > :last-child')?.focus({ preventScroll: true })
            void remove(run)
          }}
        >
          <TrashIcon size={16} />
        </IconButton>
      </div>
    </li>
  )
})

// The heights library.css gives a row in a wide and a narrow window, and a period's heading
const ROW = 64
const ROW_NARROW = 84
const HEADING = 56
// Rows this far outside the window are drawn too, so scrolling finds them ready
const MARGIN = 700
const STEP = 350

// Draws only the rows near the window, so 2,000 results open and scroll like 20
function RunList({ groups, onOpen, onRename }: { groups: ReturnType<typeof byPeriod> } & Omit<RowProps, 'run'>) {
  const ref = useRef<HTMLDivElement>(null)
  const [view, setView] = useState({ top: 0, height: 1000, narrow: false })

  useLayoutEffect(() => {
    const list = ref.current!
    const scroller = list.closest('.content')!
    const update = () => {
      // In steps, so most scroll events change nothing
      const top = Math.floor((scroller.getBoundingClientRect().top - list.getBoundingClientRect().top) / STEP) * STEP
      const next = { top, height: scroller.clientHeight, narrow: list.clientWidth <= 700 }
      setView((current) => (current.top === next.top && current.height === next.height && current.narrow === next.narrow ? current : next))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(list)
    observer.observe(scroller)
    scroller.addEventListener('scroll', update, { passive: true })
    return () => {
      observer.disconnect()
      scroller.removeEventListener('scroll', update)
    }
  }, [])

  const row = view.narrow ? ROW_NARROW : ROW
  let bottom = 0
  return (
    <div ref={ref}>
      {groups.map(({ name, runs }) => {
        const top = bottom + HEADING
        bottom = top + runs.length * row
        const from = Math.max(0, Math.floor((view.top - MARGIN - top) / row))
        const to = Math.ceil((view.top + STEP + view.height + MARGIN - top) / row)
        const drawn = runs.slice(from, Math.max(from, to))
        return (
          <section key={name} className="lib-group" aria-label={name} style={{ height: HEADING + runs.length * row }}>
            <h2>{name}</h2>
            <ul style={{ paddingTop: Math.min(from, runs.length) * row }}>
              {drawn.map((run) => (
                <Row key={run.id} run={run} onOpen={onOpen} onRename={onRename} />
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

type FilterProps = { runs: RunSummary[]; value: Filter; onChange: (filter: Filter) => void }

// Only the kinds the library holds, in the order of the New screen
function KindFilter({ runs, value, onChange }: FilterProps) {
  const counts = useMemo(() => {
    const found = new Map<Mode, number>()
    for (const { mode } of runs) found.set(mode, (found.get(mode) ?? 0) + 1)
    return found
  }, [runs])
  const order = MODES.map((m) => m.id)
  const kinds = [...counts.keys()].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))
  if (kinds.length < 2) return null
  return (
    <div className="lib-filter" role="group" aria-label="Kind of result">
      <button type="button" className="lib-chip" aria-pressed={value === 'all'} onClick={() => onChange('all')}>
        <span className="inked">All</span>
      </button>
      {kinds.map((mode) => (
        <button key={mode} type="button" className="lib-chip" aria-pressed={value === mode} style={{ '--ink': modeInk(mode) } as CSSProperties} onClick={() => onChange(mode)}>
          <span className="inked">{modeLabel(mode)}</span>
          <span className="lib-chip-count">{counts.get(mode)?.toLocaleString('en-US')}</span>
        </button>
      ))}
    </div>
  )
}

export default function LibraryScreen() {
  const { runs, error, refresh } = useRuns()
  const { go } = useNav()
  const [query, setQuery] = useState('')
  const [chosen, setFilter] = useState<Filter>('all')
  const [renaming, setRenaming] = useState<RunSummary | null>(null)
  // The last result of a kind may have been deleted
  const filter = runs?.some((run) => run.mode === chosen) ? chosen : 'all'
  // Typing and choosing a kind answer at once, also when the list takes a moment
  const search = searchable(useDeferredValue(query).trim())
  const kind = useDeferredValue(filter)

  const indexed = useMemo(() => (runs ?? []).map((run) => ({ run, words: searchable([run.title, ...run.sources].join('\n')) })), [runs])
  const shown = useMemo(() => indexed.filter(({ run, words }) => (kind === 'all' || run.mode === kind) && words.includes(search)).map((entry) => entry.run), [indexed, kind, search])
  const groups = useMemo(() => byPeriod(shown), [shown])
  const narrowed = search !== '' || kind !== 'all'
  const open = useCallback((id: string) => go({ screen: 'run', id }), [go])

  return (
    <div className="page lib-page">
      <header className="page-head">
        <div>
          <h1 className="page-title">Library</h1>
          <p className="page-lead">{ONLINE ? 'Everything you made, saved in your account.' : 'Everything you made, saved on this computer.'}</p>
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
          Every summary, card set and quiz you make is saved here by itself, so you can open or download it again later.
        </EmptyState>
      )}

      {!!runs?.length && (
        <>
          <div className="lib-tools">
            <SearchInput value={query} onChange={setQuery} placeholder="Search titles and file names" />
            <KindFilter runs={runs} value={filter} onChange={setFilter} />
          </div>
          <p className="lib-count" role="status">
            {narrowed ? `${shown.length.toLocaleString('en-US')} of ${plural(runs.length, 'result')}` : plural(runs.length, 'result')}
          </p>

          <RunList groups={groups} onOpen={open} onRename={setRenaming} />

          {shown.length === 0 && (
            <div className="lib-none">
              <EmptyState
                title="Nothing found"
                action={
                  <Button
                    onClick={() => {
                      setQuery('')
                      setFilter('all')
                    }}
                  >
                    Show everything
                  </Button>
                }
              >
                {kind === 'all' ? `No title or file name has "${query.trim()}" in it.` : `Nothing under ${modeLabel(kind)} has "${query.trim()}" in its title or file name.`}
              </EmptyState>
            </div>
          )}
        </>
      )}

      {renaming && <RenameDialog run={renaming} onClose={() => setRenaming(null)} />}
    </div>
  )
}
