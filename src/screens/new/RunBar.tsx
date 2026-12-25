import type { ReactNode } from 'react'
import type { Estimate } from '../../../electron/types'
import { Button, Notice } from '../../components/ui'
import { formatCost } from '../../lib/format'
import { ONLINE } from '../../lib/host'

type Props = {
  label: string
  empty: boolean
  estimate: Estimate | null
  estimating: boolean
  error: string | null
  // The person stopped the job, so `error` isn't a failure
  stopped: boolean
  // Why this can't start, if it can't
  blocked: ReactNode
  onStart: () => void
}

function costText({ empty, estimate, estimating }: Props): ReactNode {
  // Online, people have a number of results a day instead of a bill. The first note says how many are left.
  if (ONLINE) return empty ? 'Add a document to start' : estimating || !estimate ? 'One moment…' : <strong>{estimate.notes[0]}</strong>
  if (empty) return 'Add a document to see what it costs'
  if (estimating || !estimate) return 'Working out the cost…'
  if (estimate.costUsd === null) return "The cost can't be estimated"
  if (estimate.costUsd === 0) return <strong>Free</strong>
  const cost = formatCost(estimate.costUsd)
  return (
    <strong>
      {cost.startsWith('under') ? 'Under' : 'About'} {cost.replace('under ', '')}
    </strong>
  )
}

// Stays at the bottom of the window, so starting never scrolls out of reach
export function RunBar(props: Props) {
  const { label, empty, estimate, estimating, error, stopped, blocked, onStart } = props
  return (
    <div className="new-bar">
      {error && <Notice tone={stopped ? undefined : 'error'}>{error}</Notice>}
      <div className="new-bar-row">
        <div className="new-bar-info" aria-live="polite">
          <p className="new-cost">{costText(props)}</p>
          {blocked && <p className="new-bar-note new-blocked">{blocked}</p>}
          {!blocked &&
            estimate?.notes.slice(ONLINE ? 1 : 0).map((note) => (
              <p key={note} className="new-bar-note">
                {note}
              </p>
            ))}
        </div>
        <Button variant="primary" className="new-start" onClick={onStart} disabled={empty || !!blocked || estimating}>
          {label}
        </Button>
      </div>
    </div>
  )
}
