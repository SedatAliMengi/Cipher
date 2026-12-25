import type { ReactNode } from 'react'
import { ProgressBar } from '../../components/ui'

export default function Progress({ label, done, count, children }: { label: string; done: number; count: number; children: ReactNode }) {
  return (
    <div className="res-progress">
      <ProgressBar label={label} done={done} total={count} />
      <p>{children}</p>
    </div>
  )
}
