import { DATA_KINDS } from '../../../electron/dataKinds'
import type { ProcessOptions } from '../../../electron/types'

type Content = ProcessOptions['content']

const AUTOMATIC = {
  id: 'auto' as const,
  label: 'Choose for me',
  from: 'Any document, also when it mixes several kinds',
  teaches: 'Whatever suits each passage: tables, code and text each get their own kind of question',
  example: '',
}
const CHOICES = [AUTOMATIC, ...DATA_KINDS]

// Every kind of content gets its own recipe for questions and answers. One explanation at a time keeps eight choices readable.
export function ContentPicker({ value, onChange }: { value: Content; onChange: (content: Content) => void }) {
  const chosen = CHOICES.find((c) => c.id === value) ?? AUTOMATIC
  return (
    <>
      <div className="new-kinds">
        {CHOICES.map((c) => (
          <label key={c.id} className="new-kind">
            <input type="radio" name="new-kind" className="visually-hidden" checked={c === chosen} onChange={() => onChange(c.id)} />
            {c.label}
          </label>
        ))}
      </div>
      <dl className="new-kind-about" aria-live="polite">
        <div>
          <dt>Made for</dt>
          <dd>{chosen.from}</dd>
        </div>
        <div>
          <dt>Teaches</dt>
          <dd>{chosen.teaches}</dd>
        </div>
        {chosen.example && (
          <div>
            <dt>For example</dt>
            <dd className="new-kind-example">“{chosen.example}”</dd>
          </div>
        )}
      </dl>
    </>
  )
}
