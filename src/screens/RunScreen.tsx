import { useEffect, useState } from 'react'
import type { Run } from '../../electron/types'
import { Button, EmptyState } from '../components/ui'
import { errorMessage } from '../lib/format'
import { useNav } from '../state/nav'
import DatasetWorkspace from './DatasetWorkspace'
import DocumentPage from './DocumentPage'

// Opens a saved run in the page made for it
export default function RunScreen({ id }: { id: string }) {
  const [run, setRun] = useState<Run | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { go } = useNav()

  useEffect(() => {
    let current = true
    window.cipher.getRun(id).then(
      (loaded) => current && setRun(loaded),
      (err) => current && setError(errorMessage(err))
    )
    return () => {
      current = false
    }
  }, [id])

  if (error) {
    return (
      <div className="page">
        <EmptyState title="This result can't be opened" action={<Button onClick={() => go({ screen: 'library' })}>Back to the library</Button>}>
          {error}
        </EmptyState>
      </div>
    )
  }
  if (!run) return null
  return run.kind === 'ai-data' || run.kind === 'combined' ? <DatasetWorkspace initial={run} /> : <DocumentPage run={run} />
}
