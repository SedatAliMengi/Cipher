import type { Amount, Mode, SourceRef } from '../../../electron/types'
import { plural } from '../../lib/format'

export const sourceKey = (s: SourceRef) => (s.kind === 'file' ? s.path : s.url)

export const fileSource = (path: string): SourceRef => ({ kind: 'file', path, name: path.split(/[\\/]/).pop() ?? path })

// Adds what isn't in the list yet, also skipping repeats within the new ones
export function addUnique(current: SourceRef[], fresh: SourceRef[]): SourceRef[] {
  const seen = new Set(current.map(sourceKey))
  const added = fresh.filter((s) => !seen.has(sourceKey(s)) && seen.add(sourceKey(s)))
  return added.length ? [...current, ...added] : current
}

const TYPES: Record<string, string> = {
  pdf: 'PDF',
  docx: 'Word',
  pptx: 'PowerPoint',
  xlsx: 'Excel',
  epub: 'EPUB',
  txt: 'Text',
  md: 'Markdown',
  csv: 'CSV',
  html: 'HTML',
  htm: 'HTML',
  png: 'Image',
  jpg: 'Image',
  jpeg: 'Image',
  webp: 'Image',
  gif: 'Image',
}

// "PDF in reports" for a file, "Web page on example.com" for a link
export function sourceHint(s: SourceRef): string {
  if (s.kind === 'url') {
    const host = URL.canParse(s.url) ? new URL(s.url).hostname : ''
    return host ? `Web page on ${host}` : 'Web page'
  }
  const type = TYPES[s.name.slice(s.name.lastIndexOf('.') + 1).toLowerCase()] ?? 'File'
  const folder = s.path.split(/[\\/]/).slice(-2, -1)[0]
  // "C:" says nothing
  return folder && !folder.endsWith(':') ? `${type} in ${folder}` : type
}

export function countLabel(sources: SourceRef[]): string {
  const links = sources.filter((s) => s.kind === 'url').length
  const noun = links === 0 ? 'file' : links === sources.length ? 'link' : 'source'
  return plural(sources.length, noun)
}

const OUTPUTS: Record<Mode, [one: string, many: string]> = {
  'ai-data': ['training data', 'training data'],
  'knowledge-base': ['key facts', 'key facts'],
  'student-summary': ['a summary', 'summaries'],
  'academic-research': ['an explanation', 'explanations'],
  analytics: ['an overview of the numbers', 'overviews of the numbers'],
  flashcards: ['flashcards', 'flashcards'],
  quiz: ['a quiz', 'quizzes'],
  'plain-text': ['clean text', 'clean text'],
}

export const AMOUNTS: { value: Amount; label: string }[] = [
  { value: 'few', label: 'Fewer' },
  { value: 'normal', label: 'Normal' },
  { value: 'many', label: 'More' },
]

const output = (mode: Mode, sources: SourceRef[]) => OUTPUTS[mode][sources.length > 1 ? 1 : 0]

// Document modes give each file its own result
export const startLabel = (mode: Mode, sources: SourceRef[]) => `Make ${output(mode, sources)}${sources.length ? ` from ${countLabel(sources)}` : ''}`
export const workingLabel = (mode: Mode, sources: SourceRef[]) => `Making ${output(mode, sources)}${sources.length > 1 ? ` from ${countLabel(sources)}` : ''}`

// A PDF is the only file that can be read with or without its pictures
export const hasPdf = (sources: SourceRef[]) => sources.some((s) => /\.pdf$/i.test(s.name))
