import JSZip from 'jszip'
import { aiDataFiles } from './aiData'
import { combinedFiles } from './combine'
import { isSupported } from './fileTypes'
import type { NewRun } from './library'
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
      return documentFiles(run.data, run.sourceText, run.mode)
  }
}

function documentFiles(data: DocumentData, sourceText: string, mode: DocumentMode): Record<string, string> {
  const trainingEntry = {
    instruction: TRAINING_INSTRUCTIONS[mode],
    input: sourceText,
    output: JSON.stringify(data),
  }
  return {
    'output.json': JSON.stringify(data, null, 2),
    'training.jsonl': JSON.stringify(trainingEntry),
  }
}

// A folder per processed file with its output.json and training.jsonl, plus a summary of what was processed
function batchFiles({ mode, items, failures }: BatchResult): Record<string, string> {
  const files: Record<string, string> = {}
  const used = new Set<string>()
  for (const item of items) {
    // Files with the same name (from different folders) each get their own folder. Windows sees Report and report as one.
    let folder = baseName(item.name)
    for (let n = 2; used.has(folder.toLowerCase()); n++) folder = `${baseName(item.name)} (${n})`
    used.add(folder.toLowerCase())
    for (const [name, content] of Object.entries(documentFiles(item.data, item.text, mode))) files[`${folder}/${name}`] = content
  }
  files['batch_summary.json'] = JSON.stringify(
    { mode, processed: items.map((i) => ({ file: i.name, read_as: i.method })), failed: failures },
    null,
    2
  )
  return files
}

// A short, file-system-safe name for output files: "report.pdf" -> "report", "https://site.com/a/b" -> "site.com_a_b"
function baseName(name: string): string {
  return safeName(/^https?:\/\//i.test(name) ? name.replace(/^https?:\/\//i, '').replace(/\/+$/, '') : name.replace(/\.[a-z0-9]{2,5}$/i, ''))
}

function safeName(name: string): string {
  return name.replace(/[^\p{L}\p{N}._-]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'document'
}

const TRAINING_INSTRUCTIONS: Record<DocumentMode, string> = {
  'knowledge-base': 'Extract structured knowledge from the following document and return it as a JSON object.',
  'academic-research': 'Analyze the following academic paper and extract structured research data, returning it as a JSON object.',
  'student-summary': 'Summarize the following document for a student audience and return it as a JSON object.',
  analytics: 'Extract all significant data, metrics, trends, anomalies, and insights from the following document and return them as a JSON object.',
}
