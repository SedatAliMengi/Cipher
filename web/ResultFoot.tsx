import { Button } from '../src/components/ui'
import { rate, useAccount } from './demo/account'
import { ReportButton } from './Report'

// Under every result: that an AI wrote it, whether it helped, and where to complain
export function ResultFoot({ id }: { id: string }) {
  const run = useAccount().runs.find((r) => r.id === id)
  if (!run) return null
  return (
    <footer className="result-foot">
      <p>{run.mode === 'plain-text' ? 'Taken from your document as it is.' : 'Made with AI, which makes mistakes. Check anything important against your document.'}</p>
      <div className="result-ask">
        {run.useful === undefined ? (
          <>
            <span>Was this useful?</span>
            <Button small onClick={() => rate(id, true)}>
              Yes
            </Button>
            <Button small onClick={() => rate(id, false)}>
              No
            </Button>
          </>
        ) : (
          <span role="status">{run.useful ? 'Good to hear, thank you.' : 'Thank you. Tell us what went wrong if you like:'}</span>
        )}
        <ReportButton about="wrong" />
      </div>
    </footer>
  )
}
