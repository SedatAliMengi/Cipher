import { useMemo, useRef, useState, type CSSProperties } from 'react'
import type { BatchResult, Run } from '../../electron/types'
import { DownloadMenu } from '../components/DownloadMenu'
import { BackIcon, TrashIcon } from '../components/icons'
import { Button, IconButton, Notice, useToast } from '../components/ui'
import { modeInk, plural } from '../lib/format'
import { useNav } from '../state/nav'
import { useRuns } from '../state/runs'
import BatchFiles from './results/BatchFiles'
import { rows, text } from './results/doc'
import { markdown } from './results/markdown'
import PageHead, { Details } from './results/PageHead'
import RawData from './results/RawData'
import './results/results.css'
import ResultView, { type Data } from './results/ResultView'
import { VIEWS } from './results/views'

export type DocumentRun = Extract<Run, { kind: 'document' | 'batch' }>

const countWords = (content: string) => content.match(/\S+/g)?.length ?? 0

export default function DocumentPage({ run }: { run: DocumentRun }) {
  const { runs, remove } = useRuns()
  const { go } = useNav()
  const toast = useToast()
  const [raw, setRaw] = useState(false)
  const [file, setFile] = useState(0)
  const result = useRef<HTMLDivElement>(null)
  // The list holds the newest title after a rename
  const title = runs?.find((r) => r.id === run.id)?.title ?? text(run.title)

  const batch = run.kind === 'batch' ? ((run.data ?? {}) as Partial<BatchResult>) : null
  const items = batch ? rows(batch.items) : []
  const failures = batch ? rows(batch.failures) : []
  const item = items[file]
  const loaded = batch ? item?.data : run.data
  const data = useMemo(() => (loaded && typeof loaded === 'object' ? loaded : {}) as Data, [loaded])
  const heading = batch ? text(item?.name) : title
  const isText = run.mode === 'plain-text'
  const words = useMemo(() => (isText ? (typeof data.words === 'number' && data.words) || countWords(text(data.text)) : 0), [isText, data])

  const copy = async () => {
    try {
      // Clean text is Markdown already
      await navigator.clipboard.writeText(isText ? text(data.text) : markdown(heading, VIEWS[run.mode](data)))
      toast('Text copied')
    } catch {
      toast("Couldn't copy. Select the text and copy it yourself.")
    }
  }

  const choose = (next: number) => {
    setFile(next)
    // From far down in one file to the start of the next
    if (result.current && result.current.getBoundingClientRect().top < 0) result.current.scrollIntoView()
  }

  const canCopy = VIEWS[run.mode] && !text(data.error) && (!batch || item)
  const copyButton = canCopy && (
    <Button variant={isText ? 'primary' : undefined} onClick={copy}>
      Copy text
    </Button>
  )
  const about = words ? plural(words, 'word') : ''
  const view = raw ? (
    <RawData data={data} onClose={() => setRaw(false)} />
  ) : (
    <ResultView key={file} mode={run.mode} data={data} id={batch ? `${run.id}.${file}` : run.id} title={heading} />
  )

  return (
    <div className="page res-page" data-mode={run.mode} data-batch={batch ? '' : undefined} style={{ '--ink': modeInk(run.mode) } as CSSProperties}>
      <div className="res-bar">
        <Button variant="quiet" className="res-back" onClick={() => go({ screen: 'library' })}>
          <BackIcon size={15} />
          Library
        </Button>
        <Details run={run}>
          <Button
            small
            onClick={(e) => {
              setRaw(!raw)
              e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover()
            }}
          >
            {raw ? 'Hide raw data' : 'View JSON'}
          </Button>
        </Details>
        {!batch && copyButton}
        <DownloadMenu run={{ ...run, title }} variant={isText ? 'button' : 'primary'} label={batch ? 'Download all' : 'Download'} />
        <IconButton label="Delete" onClick={() => remove({ ...run, title })}>
          <TrashIcon />
        </IconButton>
      </div>

      <PageHead run={run} title={title} about={batch ? '' : about} />

      {failures.length > 0 && (
        <details className="res-failures">
          <summary>
            <Notice>
              {plural(failures.length, 'file')} couldn't be processed<span>Show which</span>
            </Notice>
          </summary>
          <ul>
            {failures.map((f, i) => (
              <li key={i}>
                <strong>{text(f.file)}</strong>
                <span>{text(f.reason)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {!batch ? (
        view
      ) : item ? (
        <div className="res-batch">
          <BatchFiles names={items.map((entry, i) => text(entry.name) || `File ${i + 1}`)} file={file} onChoose={choose} />
          <div ref={result} className="res-file">
            <div className="res-file-head">
              <h2>{heading}</h2>
              <p>{[text(item.method) && `Read as ${text(item.method)}`, about].filter(Boolean).join(', ')}</p>
              {copyButton}
              <DownloadMenu run={{ ...run, title: heading }} item={file} label="Download" />
            </div>
            {view}
          </div>
        </div>
      ) : (
        <p className="res-nothing">No file in this batch has a result.</p>
      )}
    </div>
  )
}
