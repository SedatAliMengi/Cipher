import { useState, type FormEvent } from 'react'
import { Button, Dialog, Segmented, useToast } from '../src/components/ui'
import { REPORT_KINDS, sendReport, type Report } from './demo/site'
import { useRouter } from './router'

const KINDS = Object.entries(REPORT_KINDS).map(([value, label]) => ({ value: value as Report['about'], label }))

// Looks like a link among links, or like a button where there are buttons
export function ReportButton({ about = 'broken', button }: { about?: Report['about']; button?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      {button ? (
        <Button onClick={() => setOpen(true)}>Report a problem</Button>
      ) : (
        <button type="button" className="text-link" onClick={() => setOpen(true)}>
          Report a problem
        </button>
      )}
      {open && <ReportDialog about={about} onClose={() => setOpen(false)} />}
    </>
  )
}

function ReportDialog({ about: first, onClose }: { about: Report['about']; onClose: () => void }) {
  const { path } = useRouter()
  const toast = useToast()
  const [about, setAbout] = useState(first)
  const [text, setText] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    sendReport({ about, text: text.trim(), page: pageOf(path) })
    onClose()
    toast('Saved. In this preview, you find it on the Admin page.')
  }
  return (
    <Dialog title="Report a problem" onClose={onClose}>
      <form className="report" onSubmit={submit}>
        <Segmented label="What it's about" value={about} options={KINDS} onChange={setAbout} />
        <label className="field">
          <span className="field-label">What happened, or what would you like?</span>
          <textarea className="textarea" rows={5} required maxLength={1000} autoFocus value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <p className="report-note">Cipher adds which page you're on, but never your document or its result.</p>
        <div className="dialog-actions">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!text.trim()}>
            Send
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

// A result's own address says nothing useful, and nobody else needs to know it
export const pageOf = (path: string) => (path.startsWith('/result/') ? '/result' : path)
