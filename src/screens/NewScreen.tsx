import { useEffect, useState } from 'react'
import { MAX_FOLDER_FILES } from '../../electron/fileTypes'
import type { ExpandedPaths, ProcessOptions, SourceRef } from '../../electron/types'
import { Button, Checkbox, Dialog, Notice, Segmented } from '../components/ui'
import { errorMessage, formatCost, plural } from '../lib/format'
import { useJob } from '../state/job'
import { useNav } from '../state/nav'
import { useRuns } from '../state/runs'
import { AddArea } from './new/AddArea'
import { ContentPicker } from './new/ContentPicker'
import { ModePicker } from './new/ModePicker'
import { RunBar } from './new/RunBar'
import { SourceList } from './new/SourceList'
import { addUnique, AMOUNTS, fileSource, hasPdf, sourceKey, startLabel } from './new/sources'
import { useEstimate } from './new/useEstimate'
import { useFileDrop } from './new/useFileDrop'
import { Working } from './new/Working'
import './new/new.css'

type Problems = { unsupported: string[]; zips: string[]; truncated: string[]; failed?: string }

// Jobs expected to cost this much or more (in US dollars) are confirmed first
const CONFIRM_FROM_USD = 1

const NONE: Problems = { unsupported: [], zips: [], truncated: [] }

// `mayStart` lets the website ask for a sign-in first; the draft stays as it is
export default function NewScreen({ mayStart }: { mayStart?: () => boolean }) {
  const { sources, setSources, mode, setMode, options, setOptions, running, stopping, progress, startedAt, error, stopped, clearError, start, stop } = useJob()
  const { go } = useNav()
  const { showDatasets } = useRuns()
  const [problems, setProblems] = useState<Problems>(NONE)
  const [noKey, setNoKey] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const { estimate, loading } = useEstimate(sources, mode, options)

  useEffect(() => {
    window.cipher
      .getAppInfo()
      .then((info) => setNoKey(!info.hasApiKey))
      .catch(() => {})
  }, [])

  const change = (update: (current: SourceRef[]) => SourceRef[]) => {
    setSources(update)
    clearError()
  }

  // Folders are searched for readable files; anything left out is named
  const addPaths = async (load: () => Promise<ExpandedPaths>) => {
    try {
      const { files, unsupported, truncated } = await load()
      // ZIPs can be datasets, which have their own screen
      const zips = showDatasets ? unsupported.filter((name) => name.toLowerCase().endsWith('.zip')) : []
      change((current) => addUnique(current, files.map(fileSource)))
      setProblems({ zips, truncated, unsupported: unsupported.filter((name) => !zips.includes(name)) })
    } catch (err) {
      setProblems({ ...NONE, failed: errorMessage(err) })
    }
  }

  const dragging = useFileDrop((files) => {
    if (running) return
    const paths = files.map((f) => window.cipher.getFilePath(f))
    if (paths.length) void addPaths(() => window.cipher.expandPaths(paths))
  })

  const addLink = (url: string) => {
    change((current) => addUnique(current, [{ kind: 'url', url, name: url }]))
    setProblems(NONE)
  }

  const setOption = <K extends keyof ProcessOptions>(name: K) => (value: ProcessOptions[K]) => {
    setOptions({ ...options, [name]: value })
    clearError()
  }

  const begin = () => {
    setConfirming(false)
    if (mayStart && !mayStart()) return
    setProblems(NONE)
    void start()
  }

  const empty = !sources.length
  // Start waits for the estimate, so an expensive job can't slip past the confirmation
  const estimating = loading || !estimate
  const cost = estimate?.costUsd ?? null
  // Most files become clean text without Claude, so without a key too. A link shows only later whether it needs Claude.
  const needsKey = noKey && (mode !== 'plain-text' || !!cost)
  const makesQuestions = mode === 'flashcards' || mode === 'quiz'
  const pdf = hasPdf(sources)

  const drop = dragging && <div className="new-drop-overlay">{running ? 'Wait for this job to finish before adding more' : 'Drop to add'}</div>

  if (running) {
    return (
      <>
        <Working sources={sources} mode={mode} progress={progress} startedAt={startedAt} stopping={stopping} onStop={stop} />
        {drop}
      </>
    )
  }

  return (
    <div className="page new-page">
      {!empty && (
        <SourceList
          sources={sources}
          onRemove={(source) => change((current) => current.filter((s) => sourceKey(s) !== sourceKey(source)))}
          onRemoveAll={() => {
            change(() => [])
            setProblems(NONE)
          }}
        />
      )}

      <AddArea large={empty} onChoose={(kind) => void addPaths(() => window.cipher.pickSources(kind))} onLink={addLink} />

      {(problems.failed || problems.truncated.length > 0 || problems.unsupported.length > 0 || problems.zips.length > 0) && (
        <div className="new-problems">
          {problems.failed && <Notice tone="error">{problems.failed}</Notice>}
          {problems.truncated.length > 0 && (
            <Notice>
              Added only the first {MAX_FOLDER_FILES} files from {problems.truncated.join(', ')}, the most Cipher takes from one folder.
            </Notice>
          )}
          {problems.unsupported.length > 0 && (
            <Notice>
              <p className="new-names">
                Cipher can't read {plural(problems.unsupported.length, 'file')}: {problems.unsupported.join(', ')}
              </p>
            </Notice>
          )}
          {problems.zips.length > 0 && (
            <Notice>
              <p className="new-names">ZIP datasets are imported on the Datasets screen, so these weren't added: {problems.zips.join(', ')}</p>
              <Button small className="new-notice-action" onClick={() => go({ screen: 'datasets' })}>
                Go to Datasets
              </Button>
            </Notice>
          )}
        </div>
      )}

      <fieldset className="new-section">
        <legend>What to make</legend>
        <ModePicker
          value={mode}
          onChange={(next) => {
            setMode(next)
            clearError()
          }}
        />
      </fieldset>

      {mode === 'ai-data' && (
        <fieldset className="new-section">
          <legend>What the documents contain</legend>
          <ContentPicker value={options.content} onChange={setOption('content')} />
        </fieldset>
      )}

      {(makesQuestions || pdf || mode === 'ai-data' || sources.length > 1) && (
        <div className="new-options">
          {makesQuestions && (
            <div className="new-amount">
              <span>{mode === 'quiz' ? 'How many questions' : 'How many cards'}</span>
              <Segmented label={mode === 'quiz' ? 'How many questions' : 'How many cards'} value={options.amount} options={AMOUNTS} onChange={setOption('amount')} />
            </div>
          )}
          {mode === 'ai-data' && (
            <>
              <Checkbox checked={options.thorough} onChange={setOption('thorough')} hint="Up to 12 for every two or three pages instead of 6, so fewer details are left out. Adds about 70% to the cost.">
                Make more questions
              </Checkbox>
              <Checkbox checked={options.review} onChange={setOption('review')} hint="Claude reads every answer again and removes the ones that don't hold up. Adds about 60% to the cost.">
                Double-check every answer
              </Checkbox>
              <Checkbox checked={options.extras} onChange={setOption('extras')} hint="For training an AI: reworded questions, answers that are wrong on purpose, and conversations. Adds about 90% to the cost.">
                Make extra formats
              </Checkbox>
            </>
          )}
          {pdf && (
            <Checkbox checked={options.readVisuals} onChange={setOption('readVisuals')} hint="Costs roughly $0.001 per page. Scanned PDFs are always read this way.">
              Read images, charts and tables in PDFs
            </Checkbox>
          )}
          {mode !== 'ai-data' && sources.length > 1 && <p className="new-note">Each file gets its own result.</p>}
        </div>
      )}

      <RunBar
        label={startLabel(mode, sources)}
        empty={empty}
        estimate={estimate}
        estimating={estimating}
        error={error}
        stopped={stopped}
        blocked={
          needsKey && (
            <>
              This needs a Claude API key. Add <code>CLAUDE_API_KEY</code> to the .env file in Cipher's folder and restart Cipher. Clean text works without one.
            </>
          )
        }
        onStart={() => (cost === null || cost >= CONFIRM_FROM_USD ? setConfirming(true) : begin())}
      />

      {confirming && (
        <Dialog title={cost === null ? "The cost can't be estimated" : `This job costs about ${formatCost(cost)}`} onClose={() => setConfirming(false)}>
          <p>
            {cost !== null
              ? "That's more than most jobs. The amount comes out of your Claude credit as the job runs."
              : mode === 'plain-text'
                ? 'A normal web page is free. Claude is only needed, and only costs something, if the link leads to a scan or an image.'
                : 'A web page usually costs a cent or two at most, but a long PDF behind a link can cost much more. You can stop the job while it runs.'}
          </p>
          <div className="dialog-actions">
            <Button onClick={() => setConfirming(false)}>Cancel</Button>
            <Button variant="primary" onClick={begin}>
              {startLabel(mode, sources)}
            </Button>
          </div>
        </Dialog>
      )}

      {drop}
    </div>
  )
}
