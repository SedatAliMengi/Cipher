import { useState } from 'react'
import { Button, Dialog } from '../../components/ui'
import { useRuns } from '../../state/runs'

export default function RenameDialog({ run, onClose }: { run: { id: string; title: string }; onClose: () => void }) {
  const [title, setTitle] = useState(run.title)
  const { rename } = useRuns()
  return (
    <Dialog title="Rename" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (title.trim() !== run.title) void rename(run.id, title.trim())
          onClose()
        }}
      >
        <label className="field">
          <span className="field-label">Title</span>
          <input className="input" value={title} maxLength={120} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <div className="dialog-actions">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!title.trim()}>
            Rename
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
