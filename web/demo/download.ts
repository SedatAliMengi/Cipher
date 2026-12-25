// Real files from the example results, made by the same code as in the desktop app. A PDF comes from the browser's own print window.
import JSZip from 'jszip'
import { ankiFile } from '../../electron/anki'
import { csvFile } from '../../electron/csv'
import { docxFile } from '../../electron/docx'
import { DOWNLOADS, type DownloadFormat } from '../../electron/downloads'
import { isWide, markdownOf, paperOf, plainTextOf, type Paper } from '../../electron/paper'
import { pageHtml } from '../../electron/pdfHtml'
import type { BatchResult, DocumentData, DocumentMode, Run } from '../../electron/types'
import { modeLabel } from '../../src/lib/format'

// The Word file asks for a Node buffer, which browsers don't have
const generate = JSZip.prototype.generateAsync as (options: object) => Promise<unknown>
JSZip.prototype.generateAsync = function (this: JSZip, options?: { type?: string }) {
  return generate.call(this, { ...options, type: options?.type === 'nodebuffer' ? 'blob' : options?.type })
} as typeof JSZip.prototype.generateAsync

async function contentOf(mode: DocumentMode, title: string, result: DocumentData, format: DownloadFormat): Promise<BlobPart> {
  const data = result as unknown as Record<string, unknown>
  const cards = mode === 'quiz' ? 'quiz' : 'flashcards'
  switch (format) {
    case 'pdf':
      throw new Error('PDF works for one document at a time. Open a document first, then save it as PDF.')
    case 'docx':
      return (await docxFile(paperOf(mode, title, data))) as unknown as Blob
    case 'txt':
      return plainTextOf(paperOf(mode, title, data))
    case 'md':
      return markdownOf(mode, title, data)
    case 'anki':
      return ankiFile(cards, title, data)
    case 'csv':
      return csvFile(cards, data, ',')
    case 'json':
      return JSON.stringify(data, null, 2)
  }
}

const EXTENSIONS: Record<DownloadFormat, string> = { docx: 'docx', pdf: 'pdf', md: 'md', txt: 'txt', anki: 'txt', csv: 'csv', json: 'json' }
const fileName = (title: string) => title.replace(/\.[a-z]{2,5}$/i, '').replace(/[<>:"/\\|?*]+/g, ' ').trim().slice(0, 80) || 'Document'

export async function download(run: Run, format: DownloadFormat, item?: number) {
  const mode = run.mode as DocumentMode
  if (!DOWNLOADS[mode].some((choice) => choice.format === format)) throw new Error("This result can't be saved in that format.")
  const label = `${modeLabel(mode)}${format === 'anki' ? ' for Anki' : ''}`
  const items = run.kind === 'batch' ? (run.data as BatchResult).items : []

  if (run.kind === 'batch' && item === undefined) {
    const zip = new JSZip()
    for (const [i, one] of items.entries()) zip.file(`${i + 1} ${fileName(one.name)}.${EXTENSIONS[format]}`, (await contentOf(mode, one.name, one.data, format)) as Blob)
    return save(await zip.generateAsync({ type: 'blob' }), `${fileName(run.title)} - ${label}.zip`)
  }
  const [title, data] = item === undefined ? [run.title, run.data as DocumentData] : [items[item].name, items[item].data]
  if (format === 'pdf') return print(paperOf(mode, title, data as unknown as Record<string, unknown>))
  save(new Blob([await contentOf(mode, title, data, format)]), `${fileName(title)} - ${label}.${EXTENSIONS[format]}`)
}

// Prints the page from a hidden frame. The browser offers "Save as PDF" there, so no server has to make the file.
function print(paper: Paper) {
  const frame = document.createElement('iframe')
  frame.className = 'print-frame'
  frame.setAttribute('aria-hidden', 'true')
  const before = document.title
  frame.srcdoc = pageHtml(paper, `@page { size: A4${isWide(paper) ? ' landscape' : ''}; margin: 19mm 20mm 21mm; } body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }`)
  frame.onload = () => {
    const page = frame.contentWindow
    if (!page) return
    page.onafterprint = () => {
      document.title = before
      // Not at once: some browsers still need the frame for a moment
      setTimeout(() => frame.remove(), 1000)
    }
    // Browsers suggest the title of the window as the file name
    document.title = fileName(paper.title)
    page.focus()
    page.print()
  }
  document.body.append(frame)
}

export function save(content: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(content)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}
