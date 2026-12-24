import { Button, useToast } from '../../components/ui'
import type { Data } from './ResultView'

// More than this takes long to lay out, and nobody reads it here
const SHOWN = 200_000

export default function RawData({ data, onClose }: { data: Data; onClose: () => void }) {
  const toast = useToast()
  const json = JSON.stringify(data, null, 2)
  const copy = () =>
    navigator.clipboard.writeText(json).then(
      () => toast('JSON copied'),
      () => toast("Couldn't copy. Select the text and copy it yourself.")
    )
  return (
    <section className="res-raw" aria-label="Raw data">
      <div className="res-tools">
        <Button onClick={onClose}>Back to the page</Button>
        <Button variant="quiet" onClick={copy}>
          Copy JSON
        </Button>
      </div>
      <pre tabIndex={0}>{json.slice(0, SHOWN)}</pre>
      {json.length > SHOWN && <p>This is only the beginning. Copy JSON takes all of it.</p>}
    </section>
  )
}
