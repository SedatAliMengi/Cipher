import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui'
import { FileIcon, FolderIcon } from '../../components/icons'

type Props = {
  // Large while there's nothing to show yet, a slim row once the list has taken over
  large: boolean
  onChoose: (kind: 'files' | 'folder') => void
  onLink: (url: string) => void
}

export function AddArea({ large, onChoose, onLink }: Props) {
  const [link, setLink] = useState('')
  const [invalid, setInvalid] = useState(false)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const url = link.trim()
    if (!url) return
    if (!/^https?:\/\/\S+$/i.test(url)) {
      setInvalid(true)
      return
    }
    onLink(url)
    setLink('')
  }

  return (
    <div className={large ? 'new-add new-add-large' : 'new-add'}>
      {large && (
        <div className="new-add-intro">
          <h1>Drop your documents here</h1>
          <p>PDF, Word, PowerPoint, Excel, EPUB, text, Markdown, CSV, HTML and images. Whole folders work too.</p>
        </div>
      )}
      <div className="new-add-buttons">
        <Button variant={large ? 'primary' : undefined} onClick={() => onChoose('files')}>
          <FileIcon size={16} />
          {large ? 'Choose files' : 'Add files'}
        </Button>
        <Button onClick={() => onChoose('folder')}>
          <FolderIcon size={16} />
          {large ? 'Choose folder' : 'Add folder'}
        </Button>
      </div>
      <form className="new-link" onSubmit={submit}>
        <input
          className="input"
          value={link}
          placeholder={large ? 'Or paste a link' : 'Paste a web page link'}
          aria-label="Web page link"
          aria-invalid={invalid}
          aria-describedby={invalid ? 'new-link-error' : undefined}
          onChange={(e) => {
            setLink(e.target.value)
            setInvalid(false)
          }}
        />
        <Button type="submit" disabled={!link.trim()}>
          Add link
        </Button>
        {invalid && (
          <p id="new-link-error" className="new-link-error" role="alert">
            Links need to start with http:// or https://
          </p>
        )}
      </form>
    </div>
  )
}
