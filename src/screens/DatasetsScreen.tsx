import { useState } from 'react'
import type { FileNote, RunSummary } from '../../electron/types'
import { CloseIcon, DownloadIcon, EditIcon, FolderIcon, MergeIcon, TrashIcon } from '../components/icons'
import { Button, Dialog, EmptyState, IconButton, Notice, useToast } from '../components/ui'
import { errorMessage, formatDate, isDatasetKind, plural, TRAINING_DATA } from '../lib/format'
import { useJob } from '../state/job'
import { useNav } from '../state/nav'
import { useRuns } from '../state/runs'
import './dataset/dataset.css'
import { useFileDrop } from './new/useFileDrop'
import RenameDialog from './results/RenameDialog'

export default function DatasetsScreen() {
  const { runs, error, refresh } = useRuns()
  const { go } = useNav()
  const { setMode, running } = useJob()
  const toast = useToast()
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [combining, setCombining] = useState(false)
  const [renaming, setRenaming] = useState<RunSummary | null>(null)
  const [importing, setImporting] = useState(false)
  const [failures, setFailures] = useState<FileNote[]>([])

  const datasets = runs?.filter((run) => isDatasetKind(run.kind)) ?? []
  // A deleted dataset must not stay selected
  const chosen = datasets.filter((run) => picked.has(run.id))

  async function importZips(paths: string[], refused: FileNote[] = []) {
    setFailures(refused)
    if (!paths.length) return
    setImporting(true)
    try {
      const result = await window.cipher.importDatasets(paths)
      setFailures([...refused, ...result.failures])
      await refresh()
      const [first] = result.runs
      if (first) toast(result.runs.length === 1 ? `Imported "${first.title}"` : `Imported ${result.runs.length} datasets`, { label: 'Open', run: () => go({ screen: 'run', id: first.id }) })
    } catch (err) {
      toast(errorMessage(err))
    }
    setImporting(false)
  }

  async function chooseZips() {
    try {
      await importZips(await window.cipher.pickDatasets())
    } catch (err) {
      toast(errorMessage(err))
    }
  }

  const dragging = useFileDrop((files) => {
    if (importing) return
    const isZip = (file: File) => /\.zip$/i.test(file.name)
    void importZips(
      files.filter(isZip).map((file) => window.cipher.getFilePath(file)),
      files.filter((file) => !isZip(file)).map((file) => ({ file: file.name, reason: 'only ZIP files exported from Cipher can be imported' }))
    )
  })

  const importButton = (
    <Button disabled={importing} onClick={() => void chooseZips()}>
      <FolderIcon size={16} />
      {importing ? 'Importing…' : 'Import ZIPs'}
    </Button>
  )

  return (
    <div className={`page ds-page${dragging ? ' ds-page-over' : ''}`}>
      <header className="page-head">
        <div>
          <h1 className="page-title">Datasets</h1>
          <p className="page-lead">{dragging ? 'Drop ZIPs exported from Cipher to import them.' : 'Questions and answers made from your documents.'}</p>
        </div>
        {datasets.length > 0 && <div className="page-actions">{importButton}</div>}
      </header>

      {error && (
        <div className="ds-message">
          <Notice tone="error">
            <p>Your datasets couldn't be loaded. {error}</p>
            <Button small onClick={() => void refresh()}>
              Try again
            </Button>
          </Notice>
        </div>
      )}
      {failures.length > 0 && (
        <div className="ds-message">
          <Notice>
            <p>{plural(failures.length, 'file')} couldn't be imported:</p>
            <ul>
              {failures.map((failure, i) => (
                <li key={i}>
                  <strong>{failure.file}</strong>: {failure.reason}
                </li>
              ))}
            </ul>
          </Notice>
          <IconButton label="Hide this message" onClick={() => setFailures([])}>
            <CloseIcon size={15} />
          </IconButton>
        </div>
      )}

      {runs && !datasets.length && (
        <EmptyState
          title="No datasets yet"
          action={
            <div className="page-actions">
              {TRAINING_DATA && (
                <Button
                  variant="primary"
                  onClick={() => {
                    // A running job keeps showing the mode it was started with
                    if (!running) setMode('ai-data')
                    go({ screen: 'new' })
                  }}
                >
                  Create training data
                </Button>
              )}
              {importButton}
            </div>
          }
        >
          {TRAINING_DATA && 'Give Cipher a document and it writes question and answer pairs from it. '}
          Import a dataset you exported before, or drop its ZIP here.
        </EmptyState>
      )}

      {datasets.length > 0 && (
        <>
          <div className="ds-combine">
            <p role="status">
              {chosen.length === 0 && 'Select two or more to combine them. Duplicates are removed and about 10% is set aside for validation.'}
              {chosen.length === 1 && 'Select at least one more to combine.'}
              {chosen.length > 1 && `${chosen.length} selected, ${plural(chosen.reduce((sum, run) => sum + (run.pairs ?? 0), 0), 'question')} before duplicates are removed.`}
            </p>
            {chosen.length > 0 && (
              <Button small variant="quiet" onClick={() => setPicked(new Set())}>
                Clear
              </Button>
            )}
            <Button small variant={chosen.length > 1 ? 'primary' : undefined} disabled={chosen.length < 2} onClick={() => setCombining(true)}>
              <MergeIcon size={15} />
              Combine
            </Button>
          </div>
          <ul>
            {datasets.map((run) => (
              <DatasetRow
                key={run.id}
                run={run}
                picked={picked.has(run.id)}
                onPick={(on) => {
                  const next = new Set(picked)
                  if (on) next.add(run.id)
                  else next.delete(run.id)
                  setPicked(next)
                }}
                onRename={() => setRenaming(run)}
              />
            ))}
          </ul>
        </>
      )}

      {combining && <CombineDialog runs={chosen} onClose={() => setCombining(false)} />}
      {renaming && <RenameDialog run={renaming} onClose={() => setRenaming(null)} />}
    </div>
  )
}

function originLine({ origin, sources }: RunSummary): string {
  const names = sources.length > 2 ? `${sources[0]} and ${sources.length - 1} more` : sources.join(' and ')
  if (origin === 'combined') return `Combined from ${names}`
  return origin === 'imported' ? `Imported, made from ${names}` : `Made from ${names}`
}

function DatasetRow({ run, picked, onPick, onRename }: { run: RunSummary; picked: boolean; onPick: (on: boolean) => void; onRename: () => void }) {
  const { go } = useNav()
  const { remove, exportZip } = useRuns()
  return (
    <li className="ds-set">
      <label className="ds-set-pick">
        <input type="checkbox" aria-label={`Select ${run.title}`} checked={picked} onChange={(e) => onPick(e.target.checked)} />
      </label>
      {/* Stretched over the whole row by CSS; the checkbox and the actions sit above it */}
      <button type="button" className="ds-set-open" onClick={() => go({ screen: 'run', id: run.id })}>
        <span className="ds-set-title">{run.title}</span>
        <span className="ds-set-origin" title={run.sources.join('\n')}>
          {originLine(run)}
        </span>
      </button>
      <span className="ds-set-pairs">{plural(run.pairs ?? 0, 'question')}</span>
      <span className="ds-set-date">{formatDate(run.createdAt)}</span>
      <div className="ds-set-actions">
        <IconButton label={`Export ${run.title} as ZIP`} onClick={() => exportZip(run.id)}>
          <DownloadIcon size={16} />
        </IconButton>
        <IconButton label={`Rename ${run.title}`} onClick={onRename}>
          <EditIcon size={16} />
        </IconButton>
        <IconButton label={`Delete ${run.title}`} onClick={() => remove(run)}>
          <TrashIcon size={16} />
        </IconButton>
      </div>
    </li>
  )
}

const MAX_NAME = 120

function defaultName(runs: RunSummary[]): string {
  const name = runs.length === 2 ? `${runs[0].title} and ${runs[1].title}` : `${runs[0].title} and ${runs.length - 1} more`
  return name.length <= MAX_NAME ? name : `${runs.length} datasets combined`
}

function CombineDialog({ runs, onClose }: { runs: RunSummary[]; onClose: () => void }) {
  const { refresh } = useRuns()
  const { go } = useNav()
  const [name, setName] = useState(() => defaultName(runs))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function combine() {
    setBusy(true)
    setError('')
    try {
      const run = await window.cipher.combineRuns(runs.map((r) => r.id), name.trim())
      await refresh()
      go({ screen: 'run', id: run.id })
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Dialog title={`Combine ${runs.length} datasets`} onClose={() => !busy && onClose()}>
      <form
        className="ds-combine-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!busy && name.trim()) void combine()
        }}
      >
        <p>This makes a new dataset. The ones you selected stay as they are.</p>
        <label className="field">
          <span className="field-label">Name</span>
          <input className="input" autoFocus maxLength={MAX_NAME} value={name} onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} />
        </label>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="dialog-actions">
          <Button variant="quiet" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>
            {busy ? 'Combining…' : 'Combine'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
