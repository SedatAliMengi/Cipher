import { useState } from 'react'
import type { BatchResult, Run } from '../../electron/types'
import { BackIcon, DownloadIcon, EditIcon, TrashIcon } from '../components/icons'
import { Button, IconButton, Notice, useToast } from '../components/ui'
import { formatCost, formatDate, modeLabel, plural } from '../lib/format'
import { useNav } from '../state/nav'
import { useRuns } from '../state/runs'
import { list, rows, text } from './results/doc'
import DocView from './results/DocView'
import { markdown } from './results/markdown'
import RenameDialog from './results/RenameDialog'
import { VIEWS } from './results/views'
import './results/results.css'

export type DocumentRun = Extract<Run, { kind: 'document' | 'batch' }>

const SHOWN_SOURCES = 3

function Sources({ sources }: { sources: string[] }) {
  const [all, setAll] = useState(false)
  const long = sources.length > SHOWN_SOURCES + 1
  return (
    <>
      <ul>
        {(long && !all ? sources.slice(0, SHOWN_SOURCES) : sources).map((source, i) => (
          <li key={i}>{source}</li>
        ))}
      </ul>
      {long && (
        <button type="button" className="res-more" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${sources.length}`}
        </button>
      )}
    </>
  )
}

export default function DocumentPage({ run }: { run: DocumentRun }) {
  const { runs, remove, exportZip } = useRuns()
  const { go } = useNav()
  const toast = useToast()
  const [renaming, setRenaming] = useState(false)
  const [json, setJson] = useState(false)
  const [file, setFile] = useState(0)
  // The list holds the newest title after a rename
  const title = runs?.find((r) => r.id === run.id)?.title ?? run.title

  const batch = run.kind === 'batch' ? (run.data as Partial<BatchResult>) : null
  const items = batch ? rows(batch.items) : []
  const failures = batch ? rows(batch.failures) : []
  const item = items[file]
  const data = ((batch ? item?.data : run.data) ?? {}) as Record<string, unknown>
  const view = VIEWS[run.mode]
  const page = view?.(data)
  const problem = text(data.error)
  const note = run.note?.replace(/^Read as:\s*/, '')
  const heading = batch ? text(item?.name) : title

  const copy = async (content: string, done: string) => {
    try {
      await navigator.clipboard.writeText(content)
      toast(done)
    } catch {
      toast("Couldn't copy. Select the text and copy it yourself.")
    }
  }

  const raw = JSON.stringify(data, null, 2)
  const reading = json ? (
    <div className="res-json">
      <Button small onClick={() => copy(raw, 'JSON copied')}>
        Copy JSON
      </Button>
      <pre tabIndex={0} aria-label="Raw JSON">
        {raw}
      </pre>
    </div>
  ) : problem ? (
    <Notice>{problem}</Notice>
  ) : page && (page.lead || page.sections.length) ? (
    <DocView key={file} page={page} runTitle={heading} />
  ) : (
    <p className="res-nothing">This result has nothing to show as a page. View JSON to see the raw data.</p>
  )

  return (
    <div className="page res-page">
      <Button variant="quiet" small className="res-back" onClick={() => go({ screen: 'library' })}>
        <BackIcon size={15} />
        Library
      </Button>

      <header className="res-head">
        <div className="res-title">
          <h1 className="page-title">{title}</h1>
          <IconButton label="Rename" onClick={() => setRenaming(true)}>
            <EditIcon />
          </IconButton>
        </div>

        <dl className="res-record">
          <dt>Result</dt>
          <dd>{batch ? `${modeLabel(run.mode)}, ${plural(items.length, 'file')}` : modeLabel(run.mode)}</dd>
          {list(run.sources).length > 0 && (
            <>
              <dt>{run.sources.length === 1 ? 'Source' : 'Sources'}</dt>
              <dd>
                <Sources sources={run.sources} />
              </dd>
            </>
          )}
          {note && (
            <>
              <dt>Read as</dt>
              <dd>{note}</dd>
            </>
          )}
          <dt>Created</dt>
          <dd>{formatDate(run.createdAt)}</dd>
          {run.costUsd !== null && (
            <>
              <dt>Cost</dt>
              <dd>{formatCost(run.costUsd)}</dd>
            </>
          )}
        </dl>

        <div className="res-actions">
          <Button variant="primary" onClick={() => exportZip(run.id)}>
            <DownloadIcon size={16} />
            Export ZIP
          </Button>
          {page && !problem && (!batch || item) && (
            <Button onClick={() => copy(markdown(heading, page), 'Text copied')}>Copy text</Button>
          )}
          <Button aria-pressed={json} className="res-toggle" onClick={() => setJson(!json)}>
            View JSON
          </Button>
          <Button variant="quiet" className="res-delete" onClick={() => remove({ ...run, title })}>
            <TrashIcon size={16} />
            Delete
          </Button>
        </div>
      </header>

      {failures.length > 0 && (
        <div className="res-failures">
          <Notice>
            <h2>{plural(failures.length, 'file')} couldn't be processed</h2>
            <ul>
              {failures.map((f, i) => (
                <li key={i}>
                  <strong>{text(f.file)}</strong>
                  <span>{text(f.reason)}</span>
                </li>
              ))}
            </ul>
          </Notice>
        </div>
      )}

      {batch ? (
        item ? (
          <div className="res-batch">
            <nav className="res-files" aria-label="Files">
              <ul>
                {items.map((entry, i) => (
                  <li key={i}>
                    <button type="button" aria-current={i === file || undefined} title={text(entry.name)} onClick={() => setFile(i)}>
                      {text(entry.name)}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
            <label className="field res-file-select">
              <span className="field-label">File</span>
              <select className="input" value={file} onChange={(e) => setFile(Number(e.target.value))}>
                {items.map((entry, i) => (
                  <option key={i} value={i}>
                    {text(entry.name)}
                  </option>
                ))}
              </select>
            </label>
            <div className="res-file">
              <h2 className="res-file-name">{heading}</h2>
              {text(item.method) && <p className="res-file-method">Read as {text(item.method)}</p>}
              {reading}
            </div>
          </div>
        ) : (
          <p className="res-nothing">No file in this batch has a result.</p>
        )
      ) : (
        reading
      )}

      {renaming && <RenameDialog run={{ id: run.id, title }} onClose={() => setRenaming(false)} />}
    </div>
  )
}
