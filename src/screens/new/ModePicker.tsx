import type { CSSProperties } from 'react'
import type { Mode } from '../../../electron/types'
import { KindGlyph } from '../../components/KindGlyph'
import { modeInfo, modeInk, MODES } from '../../lib/format'
import { SAMPLES } from './samples'

const ink = (mode: Mode) => ({ '--ink': modeInk(mode) }) as CSSProperties

// Native radios, so arrow keys work. The sheet beside them shows what the chosen kind looks like.
export function ModePicker({ value, onChange }: { value: Mode; onChange: (mode: Mode) => void }) {
  return (
    <div className="new-pick" style={ink(value)}>
      <div className="new-modes">
        {MODES.map((m) => (
          <label key={m.id} className="new-mode" style={ink(m.id)}>
            <input type="radio" name="new-mode" className="visually-hidden" value={m.id} checked={value === m.id} onChange={() => onChange(m.id)} />
            <KindGlyph mode={m.id} />
            <span className="new-mode-name inked">{m.label}</span>
          </label>
        ))}
      </div>
      <div className="new-preview">
        <p className="new-preview-text" aria-live="polite">
          {modeInfo(value).description}
        </p>
        <figure className="sheet new-sample">
          <div key={value} className="new-sample-page" aria-hidden="true">
            {SAMPLES[value]}
          </div>
          <figcaption>Example, from a report about city bikes</figcaption>
        </figure>
      </div>
    </div>
  )
}
