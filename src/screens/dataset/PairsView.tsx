import { useDeferredValue, useMemo, useRef, useState } from 'react'
import type { Chunk, Pair } from '../../../electron/formats'
import { PAIR_TYPES, type PairType } from '../../../electron/dataKinds'
import type { PairEdits } from '../../../electron/types'
import { CheckIcon, TrashIcon } from '../../components/icons'
import { Button, IconButton, SearchInput, useToast } from '../../components/ui'
import { plural } from '../../lib/format'
import { draftOf, getEditing, setEditing, useEditing, type Editing } from './drafts'
import PairDetail from './PairDetail'
import { searchable } from './search'
import { useKeys } from './useKeys'
import type { Row } from './usePairs'
import VirtualList from './VirtualList'

type Status = 'all' | 'unchecked' | 'checked' | 'edited'

const STATUSES: { value: Status; label: string; matches: (pair: Pair) => boolean }[] = [
  { value: 'all', label: 'All', matches: () => true },
  { value: 'unchecked', label: 'Not checked', matches: (p) => !p.checked },
  { value: 'checked', label: 'Checked', matches: (p) => !!p.checked },
  { value: 'edited', label: 'Edited', matches: (p) => !!p.edited },
]

// The types that occur, most frequent first
function countTypes(rows: Row[]): [PairType, number][] {
  const counts = new Map<PairType, number>()
  for (const { pair } of rows) if (pair.type) counts.set(pair.type, (counts.get(pair.type) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])
}

// Pairs are replaced, never changed, so their search text can be remembered
const searchTexts = new WeakMap<Pair, string>()
function searchText(pair: Pair): string {
  let text = searchTexts.get(pair)
  if (text === undefined) searchTexts.set(pair, (text = searchable([pair.instruction, pair.output, pair.quote].join('\n'))))
  return text
}

// `active` is false while another view covers this one
type Props = { runId: string; active: boolean; rows: Row[]; chunks: Chunk[]; edit: (edits: PairEdits) => void }

export default function PairsView({ runId, active, rows, chunks, edit }: Props) {
  const toast = useToast()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<Status>('all')
  const [source, setSource] = useState('')
  const [type, setType] = useState('')
  const [currentId, setCurrentId] = useState(() => getEditing(runId)?.id ?? rows[0]?.pair.id)
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const stored = useEditing(runId)
  // Where the selection was, so it moves to the neighbour when its pair is deleted or no longer fits the filter
  const lastIndex = useRef(0)
  const lastFilter = useRef('')
  const lastPicked = useRef(0)
  const searchBox = useRef<HTMLDivElement>(null)

  const sources = useMemo(() => [...new Set(rows.map((row) => row.pair.source))], [rows])
  const types = useMemo(() => countTypes(rows), [rows])
  const search = searchable(useDeferredValue(query).trim())
  // Deleting a source's last pair takes it out of the list, so its filter stops applying
  const onlySource = sources.includes(source) ? source : ''
  const onlyType = types.some(([t]) => t === type) ? type : ''
  const shown = useMemo(() => {
    const { matches } = STATUSES.find((s) => s.value === status)!
    return rows.filter(({ pair }) => matches(pair) && (!onlySource || pair.source === onlySource) && (!onlyType || pair.type === onlyType) && (!search || searchText(pair).includes(search)))
  }, [rows, status, onlySource, onlyType, search])

  // New results start at the top
  const filter = JSON.stringify([status, onlySource, onlyType, search])
  if (lastFilter.current !== filter) {
    lastFilter.current = filter
    lastIndex.current = 0
  }

  // A pair being edited stays open, whatever the filters say
  const edited = stored && rows.find((row) => row.pair.id === stored.id)
  const editing = edited ? stored : null
  let index = shown.findIndex((row) => row.pair.id === (editing?.id ?? currentId))
  if (index < 0 && !edited) index = Math.min(lastIndex.current, shown.length - 1)
  if (index >= 0) lastIndex.current = index
  const current = edited ?? shown[index]
  const pickedRows = picked.size ? shown.filter((row) => picked.has(row.pair.id)) : []

  function offerBack(lost: Editing) {
    toast('Your edits were discarded', {
      label: 'Bring back',
      run: () => {
        // Another pair may be open for editing by now, and its text mustn't disappear either
        const open = getEditing(runId)
        setEditing(runId, lost)
        if (open && open.id !== lost.id) offerBack(open)
      },
    })
  }

  function stopEditing() {
    if (!editing || !edited) return
    const changed = JSON.stringify(editing.draft) !== JSON.stringify(draftOf(edited.pair))
    if (changed) offerBack(editing)
    setCurrentId(editing.id)
    setEditing(runId, null)
  }

  function select(i: number) {
    const row = shown[i]
    if (!row || (editing && row.pair.id === editing.id)) return
    stopEditing()
    setCurrentId(row.pair.id)
  }

  function startEditing() {
    if (current) setEditing(runId, { id: current.pair.id, draft: draftOf(current.pair) })
  }

  function saveDraft() {
    if (!editing || !edited) return
    const { pair } = edited
    const next: Pair = {
      ...pair,
      instruction: editing.draft.instruction.trim(),
      output: editing.draft.output.trim(),
      variants: editing.draft.variants.split('\n').map((v) => v.trim()).filter(Boolean),
      rejected: editing.draft.rejected.trim(),
      edited: true,
    }
    if (!next.instruction || !next.output) return
    setCurrentId(pair.id)
    setEditing(runId, null)
    if (JSON.stringify(draftOf(next)) !== JSON.stringify(draftOf(pair))) edit({ update: [next] })
  }

  // Checking goes on to the next pair, so reviewing is one key per pair
  function toggleChecked() {
    if (!current) return
    const { pair } = current
    edit({ update: [{ ...pair, checked: !pair.checked }] })
    setCurrentId(pair.checked ? pair.id : (shown[index + 1]?.pair.id ?? pair.id))
  }

  function remove(targets: Row[]) {
    if (!targets.length) return
    const pairs = targets.map((row) => row.pair)
    const ids = pairs.map((p) => p.id)
    if (current && !ids.includes(current.pair.id)) setCurrentId(current.pair.id)
    if (editing && ids.includes(editing.id)) setEditing(runId, null)
    edit({ remove: ids })
    setPicked(new Set())
    toast(pairs.length === 1 ? 'Deleted 1 pair' : `Deleted ${plural(pairs.length, 'pair')}`, {
      label: 'Undo',
      run: () => {
        edit({ restore: pairs })
        setCurrentId(ids[0])
      },
    })
  }

  function checkPicked() {
    edit({ update: pickedRows.filter((row) => !row.pair.checked).map((row) => ({ ...row.pair, checked: true })) })
    toast(`Marked ${plural(pickedRows.length, 'pair')} as checked`)
    setPicked(new Set())
  }

  // Shift picks everything between the last box and this one
  function pick(i: number, on: boolean, range: boolean) {
    const [from, to] = range ? [Math.min(i, lastPicked.current), Math.max(i, lastPicked.current)] : [i, i]
    const next = new Set(picked)
    for (const row of shown.slice(from, to + 1)) {
      if (on) next.add(row.pair.id)
      else next.delete(row.pair.id)
    }
    lastPicked.current = i
    setPicked(next)
  }

  const whenReading = (action: () => void) => () => {
    if (!editing) action()
  }
  const next = whenReading(() => select(index + 1))
  const previous = whenReading(() => select(index - 1))
  const keys = {
    j: next,
    ArrowDown: next,
    k: previous,
    ArrowUp: previous,
    c: whenReading(toggleChecked),
    e: whenReading(startEditing),
    Delete: whenReading(() => current && remove([current])),
    '/': () => searchBox.current?.querySelector('input')?.focus(),
    Escape: () => (editing ? stopEditing() : setPicked(new Set())),
  }
  useKeys(active ? keys : {})

  return (
    <div className="ds-panes">
      <section className="ds-side" aria-label="Pairs">
        <div className="ds-filters">
          <div
            ref={searchBox}
            onKeyDown={(e) => {
              // Enter and Escape both return to the single-key shortcuts
              if (e.key !== 'Escape' && e.key !== 'Enter') return
              if (e.key === 'Escape') setQuery('')
              e.preventDefault()
              ;(e.target as HTMLElement).blur()
            }}
          >
            <SearchInput value={query} onChange={setQuery} placeholder="Search pairs and quotes" />
          </div>
          {sources.length > 1 && (
            <select className="input ds-source" aria-label="Source" value={onlySource} onChange={(e) => setSource(e.target.value)}>
              <option value="">All sources</option>
              {sources.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          )}
          {types.length > 1 && (
            <select className="input ds-source" aria-label="Type of question" value={onlyType} onChange={(e) => setType(e.target.value)}>
              <option value="">All types of questions</option>
              {types.map(([t, count]) => (
                <option key={t} value={t}>
                  {PAIR_TYPES[t]} ({count.toLocaleString('en-US')})
                </option>
              ))}
            </select>
          )}
          <div className="ds-status" role="group" aria-label="Show">
            {STATUSES.map((s) => (
              <button key={s.value} type="button" aria-pressed={s.value === status} onClick={() => setStatus(s.value)}>
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="ds-count">
          <input
            type="checkbox"
            aria-label="Select all shown pairs"
            checked={shown.length > 0 && pickedRows.length === shown.length}
            disabled={!shown.length}
            ref={(el) => {
              if (el) el.indeterminate = pickedRows.length > 0 && pickedRows.length < shown.length
            }}
            onChange={(e) => setPicked(new Set(e.target.checked ? shown.map((row) => row.pair.id) : []))}
          />
          {pickedRows.length ? (
            <>
              <span role="status">{pickedRows.length.toLocaleString('en-US')} selected</span>
              <IconButton label="Mark selected as checked" onClick={checkPicked}>
                <CheckIcon size={16} />
              </IconButton>
              <IconButton label="Delete selected" onClick={() => remove(pickedRows)}>
                <TrashIcon size={16} />
              </IconButton>
            </>
          ) : (
            <span role="status">{shown.length === rows.length ? plural(rows.length, 'pair') : `${shown.length.toLocaleString('en-US')} of ${plural(rows.length, 'pair')}`}</span>
          )}
        </div>

        {shown.length > 0 && (
          <VirtualList label="Pairs" count={shown.length} rowHeight={80} current={index}>
            {(i, tabStop) => {
              const { pair, split } = shown[i]
              return (
                <div className={`ds-row${pair.checked ? ' ds-row-checked' : ''}`} data-current={i === index || undefined}>
                  <input
                    type="checkbox"
                    tabIndex={tabStop ? 0 : -1}
                    aria-label={`Select: ${pair.instruction}`}
                    checked={picked.has(pair.id)}
                    onChange={(e) => pick(i, e.target.checked, (e.nativeEvent as MouseEvent).shiftKey)}
                  />
                  <button type="button" tabIndex={tabStop ? 0 : -1} aria-current={i === index} onClick={() => select(i)}>
                    <span className="ds-row-question">{pair.instruction}</span>
                    <span className="ds-row-meta">
                      {pair.checked && <CheckIcon size={14} />}
                      {pair.checked && <span className="visually-hidden">Checked. </span>}
                      {sources.length > 1 && <span className="ds-row-source">{pair.source}</span>}
                      {pair.type && <span>{PAIR_TYPES[pair.type]}</span>}
                      <span>Chunk {pair.chunk}</span>
                      {split === 'validation' && <span>Validation</span>}
                      {pair.edited && <span>Edited</span>}
                    </span>
                  </button>
                </div>
              )
            }}
          </VirtualList>
        )}
        {shown.length === 0 && (
          <div className="ds-none">
            <p>{rows.length ? 'No pairs match these filters.' : 'This dataset has no pairs left.'}</p>
            {rows.length > 0 && (
              <Button
                small
                onClick={() => {
                  setQuery('')
                  setStatus('all')
                  setSource('')
                  setType('')
                }}
              >
                Show all pairs
              </Button>
            )}
          </div>
        )}
        <p className="ds-keys">
          <kbd>J</kbd> next <kbd>K</kbd> previous <kbd>/</kbd> search
        </p>
      </section>

      {current ? (
        <PairDetail
          // A fresh page for every pair, so its scroll position and the marker start over
          key={current.pair.id}
          row={current}
          position={index >= 0 ? `${(index + 1).toLocaleString('en-US')} of ${shown.length.toLocaleString('en-US')}` : ''}
          chunks={chunks}
          draft={editing?.draft ?? null}
          onDraft={(draft) => setEditing(runId, { id: current.pair.id, draft })}
          onEdit={startEditing}
          onSave={saveDraft}
          onCancel={stopEditing}
          onToggleChecked={toggleChecked}
          onDelete={() => remove([current])}
        />
      ) : (
        <div className="ds-nothing" />
      )}
    </div>
  )
}
