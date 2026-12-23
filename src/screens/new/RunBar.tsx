import type { ReactNode } from 'react'
import type { Estimate, Progress } from '../../../electron/types'
import { Button, Notice, ProgressBar } from '../../components/ui'
import { formatCost } from '../../lib/format'

type Props = {
  label: string
  estimate: Estimate | null
  estimating: boolean
  running: boolean
  stopping: boolean
  progress: Progress | null
  error: string | null
  blocked: boolean
  // False for a single document in a document mode: it has no usable result until it's finished
  keepsPartial: boolean
  onStart: () => void
  onStop: () => void
}

function costText(estimate: Estimate | null, estimating: boolean): ReactNode {
  if (estimating || !estimate) return 'Working out the cost…'
  if (estimate.costUsd === null) return "The cost can't be estimated"
  const cost = formatCost(estimate.costUsd)
  return (
    <strong>
      {cost.startsWith('under') ? 'Under' : 'About'} {cost.replace('under ', '')}
    </strong>
  )
}

// Stays at the bottom of the window, so starting and stopping never scroll out of reach
export function RunBar({ label, estimate, estimating, running, stopping, progress, error, blocked, keepsPartial, onStart, onStop }: Props) {
  return (
    <div className="new-bar">
      {error && !running && <Notice tone="error">{error}</Notice>}
      {running ? (
        <div className="new-bar-row">
          <div className="new-bar-info">
            <p role="status">{stopping ? 'Stopping after the current step…' : (progress?.label ?? 'Starting…')}</p>
            <ProgressBar done={progress?.done ?? 0} total={progress?.total ?? 1} label="Job progress" />
            <p className="new-bar-note">{keepsPartial ? 'If you stop, finished parts are kept. A document Claude is still reading is not.' : 'If you stop now, nothing is saved, because the document isn\'t finished.'}</p>
          </div>
          <Button onClick={onStop} disabled={stopping}>
            Stop
          </Button>
        </div>
      ) : (
        <div className="new-bar-row">
          <div className="new-bar-info" aria-live="polite">
            <p className="new-cost">{costText(estimate, estimating)}</p>
            {estimate?.notes.map((note) => (
              <p key={note} className="new-bar-note">
                {note}
              </p>
            ))}
          </div>
          <Button variant="primary" className="new-start" onClick={onStart} disabled={blocked || estimating}>
            {label}
          </Button>
        </div>
      )}
    </div>
  )
}
