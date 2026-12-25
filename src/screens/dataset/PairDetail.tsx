import { useEffect, useMemo, useRef } from 'react'
import type { Chunk, Pair } from '../../../electron/formats'
import { CheckIcon, EditIcon, TrashIcon } from '../../components/icons'
import { Button } from '../../components/ui'
import type { Draft } from './drafts'
import Passage from './Passage'
import { locateQuote, type QuoteMatch } from './quote'
import type { Row } from './usePairs'

// Stays open or closed while going through the questions
let extrasOpen = false

type Props = {
  row: Row
  position: string
  chunks: Chunk[]
  // Set while editing
  draft: Draft | null
  onDraft: (draft: Draft) => void
  onEdit: () => void
  onSave: () => void
  onCancel: () => void
  onToggleChecked: () => void
  onDelete: () => void
}

export default function PairDetail({ row: { pair, split }, position, chunks, draft, onDraft, onEdit, onSave, onCancel, onToggleChecked, onDelete }: Props) {
  const incomplete = !!draft && (!draft.instruction.trim() || !draft.output.trim())
  return (
    <section className="ds-detail" aria-label="Selected question">
      <div className="ds-bar">
        {draft ? (
          <>
            <Button small variant="primary" disabled={incomplete} onClick={onSave}>
              Save changes <kbd>Ctrl Enter</kbd>
            </Button>
            <Button small variant="quiet" onClick={onCancel}>
              Cancel <kbd>Esc</kbd>
            </Button>
            {incomplete && (
              <span className="ds-bar-note" role="status">
                Fill in both the question and the answer.
              </span>
            )}
          </>
        ) : (
          <>
            <Button small className={pair.checked ? 'ds-is-checked' : ''} aria-pressed={!!pair.checked} title={pair.checked ? 'Take the check mark off' : 'Mark as checked and go to the next question'} onClick={onToggleChecked}>
              <CheckIcon size={15} />
              {pair.checked ? 'Checked' : 'Mark as checked'} <kbd>C</kbd>
            </Button>
            <Button small variant="quiet" onClick={onEdit}>
              <EditIcon size={15} />
              Edit <kbd>E</kbd>
            </Button>
            <Button small variant="quiet" onClick={onDelete}>
              <TrashIcon size={15} />
              Delete <kbd>Del</kbd>
            </Button>
            <span className="ds-bar-note ds-bar-position">{position}</span>
          </>
        )}
      </div>

      <div className="ds-spread">
        {draft ? (
          <Editor draft={draft} onDraft={onDraft} onSave={onSave} onCancel={onCancel} />
        ) : (
          <article className="ds-pair" tabIndex={0} aria-label="Question and answer" data-scrolls>
            <h2>{pair.instruction}</h2>
            <p className="ds-answer">{pair.output}</p>
            {(pair.variants.length > 0 || pair.rejected) && (
              <details className="ds-extras" open={extrasOpen} onToggle={(e) => (extrasOpen = e.currentTarget.open)}>
                <summary>Extras for training an AI</summary>
                {pair.variants.length > 0 && (
                  <div className="ds-extra">
                    <h3>The same question in other words</h3>
                    <ul>
                      {pair.variants.map((variant, i) => (
                        <li key={i}>{variant}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {pair.rejected && (
                  <div className="ds-extra">
                    <h3>A wrong answer</h3>
                    <p className="ds-extra-hint">Wrong on purpose, to teach an AI which answer is better.</p>
                    <p>{pair.rejected}</p>
                  </div>
                )}
              </details>
            )}
            {split && <p className="ds-split">{split === 'training' ? 'Used for training.' : 'Set aside for testing, so it is never trained on.'}</p>}
          </article>
        )}
        <Source pair={pair} chunks={chunks} />
      </div>
    </section>
  )
}

function Editor({ draft, onDraft, onSave, onCancel }: { draft: Draft; onDraft: (draft: Draft) => void; onSave: () => void; onCancel: () => void }) {
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => form.current?.querySelector('textarea')?.focus(), [])

  const field = (name: keyof Draft, label: string, hint?: string) => (
    <label className="field">
      <span className="field-label">{label}</span>
      <textarea className="textarea ds-field" name={name} spellCheck={false} value={draft[name]} onChange={(e) => onDraft({ ...draft, [name]: e.target.value })} />
      {hint && <span className="ds-extra-hint">{hint}</span>}
    </label>
  )
  return (
    <form
      ref={form}
      className="ds-pair ds-editor"
      aria-label="Edit question and answer"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onCancel()
        else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) onSave()
        else return
        e.preventDefault()
      }}
    >
      {field('instruction', 'Question')}
      {field('output', 'Answer')}
      {field('variants', 'The same question in other words', 'One on each line.')}
      {field('rejected', 'A wrong answer', 'Wrong on purpose, to teach an AI which answer is better. Leave it empty to skip.')}
    </form>
  )
}

const NONE: never[] = []

type Found = QuoteMatch & { chunk: Chunk }

// Combined datasets can hold several passages with the same source and number, so take the one with the quote in it
function findPassage({ source, chunk, quote }: Pair, chunks: Chunk[]): Found | null {
  let best: Found | null = null
  for (const candidate of chunks) {
    if (candidate.chunk !== chunk || candidate.source !== source) continue
    const found = { chunk: candidate, ...locateQuote(quote, candidate.text) }
    if (found.complete) return found
    if (!best || found.ranges.length > best.ranges.length) best = found
  }
  return best
}

function Source({ pair, chunks }: { pair: Pair; chunks: Chunk[] }) {
  const { source, chunk, quote } = pair
  const found = useMemo(() => findPassage(pair, chunks), [source, chunk, quote, chunks])

  let problem = ''
  if (!found) problem = 'The text this answer came from is not in this dataset.'
  else if (!quote) problem = 'This answer has no quote, so nothing is marked in the text.'
  else if (!found.complete) problem = found.ranges.length ? 'Only part of the quote could be found in this text.' : "The quote couldn't be found in this text."

  return (
    <Passage heading="Where the answer comes from" source={source} chunk={chunk} text={found?.chunk.text ?? ''} ranges={found?.ranges ?? NONE}>
      {problem && (
        <div className="ds-lost">
          <p>{problem}</p>
          {quote && <blockquote>{quote}</blockquote>}
        </div>
      )}
    </Passage>
  )
}
