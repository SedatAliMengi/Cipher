import JSZip from 'jszip'
import { aiDataFiles } from './aiData'
import { combinedFiles } from './combine'
import { isSupported } from './fileTypes'
import type { NewRun } from './library'
import { markdownOf } from './paper'
import type { BatchResult, DocumentData, DocumentMode } from './types'

// The run as a ZIP, with a default file name made from its title
export async function zipFor(run: NewRun): Promise<{ fileName: string; content: Buffer }> {
  const zip = new JSZip()
  for (const [name, content] of Object.entries(filesFor(run))) zip.file(name, content)
  // Titles are often file names, but a dot can also just be part of one ("Report 2.10")
  const name = isSupported(run.title) || /^https?:\/\//i.test(run.title) ? baseName(run.title) : safeName(run.title)
  return { fileName: `${name}_${run.mode}.zip`, content: await zip.generateAsync({ type: 'nodebuffer' }) }
}

export function filesFor(run: NewRun): Record<string, string> {
  switch (run.kind) {
    case 'ai-data':
      return aiDataFiles(run.data)
    case 'combined':
      return combinedFiles(run.data)
    case 'batch':
      return batchFiles(run.data)
    case 'document':
      return resultFiles('output', run.mode, run.title, run.data)
  }
}

// Markdown to read, JSON with everything
const resultFiles = (name: string, mode: DocumentMode, title: string, data: DocumentData): Record<string, string> => ({
  [`${name}.md`]: markdownOf(mode, title, data),
  [`${name}.json`]: JSON.stringify(data, null, 2),
})

// The result of every processed file, plus a summary of what was processed
function batchFiles({ mode, items, failures }: BatchResult): Record<string, string> {
  const files: Record<string, string> = {}
  const unique = uniqueNames()
  const summary = unique('batch_summary')
  for (const item of items) Object.assign(files, resultFiles(unique(baseName(item.name)), mode, item.name, item.data))
  files[`${summary}.json`] = JSON.stringify(
    { mode, processed: items.map((i) => ({ file: i.name, read_as: i.method })), failed: failures },
    null,
    2
  )
  return files
}

// Files with the same name (from different folders) are told apart with a number. Windows sees Report and report as one.
export function uniqueNames(): (name: string) => string {
  const used = new Set<string>()
  return (name) => {
    let unique = name
    for (let n = 2; used.has(unique.toLowerCase()); n++) unique = `${name} (${n})`
    used.add(unique.toLowerCase())
    return unique
  }
}

// A short, file-system-safe name for output files: "report.pdf" -> "report", "https://site.com/a/b" -> "site.com_a_b"
function baseName(name: string): string {
  return safeName(/^https?:\/\//i.test(name) ? name.replace(/^https?:\/\//i, '').replace(/\/+$/, '') : name.replace(/\.[a-z0-9]{2,5}$/i, ''))
}

function safeName(name: string): string {
  return name.replace(/[^\p{L}\p{N}._-]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'document'
}
