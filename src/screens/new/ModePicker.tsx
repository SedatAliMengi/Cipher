import type { Mode } from '../../../electron/types'
import { MODES } from '../../lib/format'

// Native radios, so arrow keys work. AI training data is the main product and gets its own, larger row.
export function ModePicker({ value, onChange }: { value: Mode; onChange: (mode: Mode) => void }) {
  return (
    <div className="new-modes">
      {MODES.map((m) => (
        <label key={m.id} className={m.id === 'ai-data' ? 'new-mode new-mode-main' : 'new-mode'}>
          <input type="radio" name="new-mode" value={m.id} checked={value === m.id} onChange={() => onChange(m.id)} />
          <span className="new-mode-name">{m.label}</span>
          <span className="new-mode-text">
            {m.description}
            {m.id === 'ai-data' && '. Ready for fine-tuning a model.'}
          </span>
        </label>
      ))}
    </div>
  )
}
