import JSZip from 'jszip'
import { modeLabel } from '../src/lib/format'
import { rows, text } from '../src/screens/results/doc'
import { VIEWS } from '../src/screens/results/views'
import { ankiFile } from './anki'
import { csvFile } from './csv'
import { docxFile } from './docx'
import { DOWNLOADS, type DownloadFormat } from './downloads'
import { uniqueNames } from './exportFiles'
import { isSupported } from './fileTypes'
import { markdownOf, paperOf, plainTextOf } from './paper'
import { pdfFile } from './pdfPage'
import type { BatchResult, DocumentMode, Run } from './types'

// A file that's ready to be saved: its name for the dialog, and what makes the content once a place is chosen
export type FileToSave = {
  fileName: string
  filter: { name: string; extensions: string[] }
  make: () => Promise<Buffer | string>
}

// One result, the way the downloads read it
type Source = { mode: DocumentMode; title: string; data: Record<string, unknown> }

const TYPES: Record<DownloadFormat, { extension: string; name: string }> = {
  docx: { extension: 'docx', name: 'Word document' },
  pdf: { extension: 'pdf', name: 'PDF document' },
  md: { extension: 'md', name: 'Markdown file' },
  txt: { extension: 'txt', name: 'Text file' },
  anki: { extension: 'txt', name: 'Text file for Anki' },
  csv: { extension: 'csv', name: 'CSV file' },
  json: { extension: 'json', name: 'JSON file' },
}

export function prepareDownload(run: Run, format: DownloadFormat, item: number | undefined, separator: string): FileToSave {
  if (run.kind !== 'document' && run.kind !== 'batch') throw new Error(`"${run.title}" is a dataset. Export it as a ZIP instead.`)
  if (!DOWNLOADS[run.mode]?.some((choice) => choice.format === format)) throw new Error("This result can't be saved in that format.")
  const { extension, name } = TYPES[format]
  const label = `${modeLabel(run.mode)}${format === 'anki' ? ' for Anki' : ''}`

  if (run.kind === 'batch' && item === undefined) {
    const sources = itemsOf(run.data, run.mode)
    if (sources.every((source) => isEmpty(source, format))) throw new Error(NOTHING)
    return {
      fileName: `${fileNameOf(run.title)} - ${label}.zip`,
      filter: { name: 'ZIP file', extensions: ['zip'] },
      make: () => zipOf(sources, format, extension, separator),
    }
  }

  const source = run.kind === 'batch' ? itemsOf(run.data, run.mode)[item!] : { mode: run.mode, title: run.title, data: run.data as Record<string, unknown> }
  if (!source) throw new Error("This file isn't in the result.")
  if (isEmpty(source, format)) throw new Error(NOTHING)
  return {
    fileName: `${fileNameOf(source.title)} - ${label}.${extension}`,
    filter: { name, extensions: [extension] },
    make: () => contentOf(source, format, separator),
  }
}

const NOTHING = 'There is nothing in this result to download.'

const itemsOf = (data: BatchResult, mode: DocumentMode): Source[] =>
  rows(data.items).map((item) => ({ mode, title: text(item.name) || 'Document', data: rows([item.data])[0] ?? {} }))

// JSON holds whatever is there, so it's never empty
const isEmpty = ({ mode, title, data }: Source, format: DownloadFormat) => format !== 'json' && !paperOf(mode, title, data).parts.length

async function zipOf(sources: Source[], format: DownloadFormat, extension: string, separator: string): Promise<Buffer> {
  const zip = new JSZip()
  const unique = uniqueNames()
  for (const source of sources) zip.file(`${unique(fileNameOf(source.title))}.${extension}`, await contentOf(source, format, separator))
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
}

export async function contentOf(source: Source, format: DownloadFormat, separator: string): Promise<Buffer | string> {
  const { mode, data } = source
  const title = titleOf(source)
  switch (format) {
    case 'docx':
      return docxFile(paperOf(mode, title, data))
    case 'pdf':
      return pdfFile(paperOf(mode, title, data))
    case 'txt':
      return plainTextOf(paperOf(mode, title, data))
    case 'md':
      return markdownOf(mode, title, data)
    case 'anki':
      return ankiFile(mode === 'quiz' ? 'quiz' : 'flashcards', title, data)
    case 'csv':
      return csvFile(mode === 'quiz' ? 'quiz' : 'flashcards', data, separator)
    case 'json':
      return JSON.stringify(data, null, 2)
  }
}

// What stands above the page. Titles in the library are shortened, and a file's name says less than the title found in it.
function titleOf({ mode, title, data }: Source): string {
  const own = VIEWS[mode](data).title
  const shortened = title.endsWith('…') && own.replace(/\s+/g, ' ').startsWith(title.slice(0, -1))
  return own && (shortened || isSupported(title) || isLink(title)) ? own : title
}

const isLink = (title: string) => /^https?:\/\//i.test(title)

// A readable name every system accepts: "report.pdf" -> "report", "AC/DC: why?" -> "AC DC why"
export function fileNameOf(title: string): string {
  const name = isLink(title) ? title.replace(/^https?:\/\//i, '') : isSupported(title) ? title.replace(/\.[^.]+$/, '') : title
  const clean = name
    .replace(/[<>:"/\\|?*\p{Cc}\p{Cs}\u200e\u200f\u202a-\u202e\u2066-\u2069]+/gu, ' ')
    .replace(/\s+/g, ' ')
  const short = [...clean].slice(0, 80).join('').replace(/^[ .]+|[ .]+$/g, '')
  // Windows keeps these names for itself, whatever comes after the dot
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(short)) return `_${short}`
  return short || 'Document'
}
