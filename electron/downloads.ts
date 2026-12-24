// What each kind of result can be downloaded as. No Node imports here, so the interface can use this too.
import type { DocumentMode } from './types'

export type DownloadFormat = 'docx' | 'pdf' | 'md' | 'txt' | 'anki' | 'csv' | 'json'
export type DownloadChoice = { format: DownloadFormat; label: string; hint: string }

const WORD: DownloadChoice = { format: 'docx', label: 'Word', hint: 'To edit or print' }
const PDF: DownloadChoice = { format: 'pdf', label: 'PDF', hint: 'To share or print' }
const MARKDOWN: DownloadChoice = { format: 'md', label: 'Markdown', hint: 'For Obsidian, Notion and other note apps' }
const TEXT: DownloadChoice = { format: 'txt', label: 'Plain text', hint: 'Opens anywhere' }
const ANKI: DownloadChoice = { format: 'anki', label: 'Anki', hint: 'A text file to open in Anki with File, Import' }
const CSV: DownloadChoice = { format: 'csv', label: 'Spreadsheet (CSV)', hint: 'For Excel, Google Sheets and Quizlet' }
const JSON_FILE: DownloadChoice = { format: 'json', label: 'JSON', hint: 'For developers' }

const PAGE = [WORD, PDF, MARKDOWN, TEXT, JSON_FILE]

// The first one is the most useful for that kind of result
export const DOWNLOADS: Record<DocumentMode, DownloadChoice[]> = {
  'student-summary': PAGE,
  'academic-research': PAGE,
  'knowledge-base': PAGE,
  analytics: PAGE,
  flashcards: [ANKI, CSV, PDF, WORD, MARKDOWN, JSON_FILE],
  quiz: [PDF, WORD, ANKI, CSV, MARKDOWN, JSON_FILE],
  'plain-text': [MARKDOWN, TEXT, WORD, PDF],
}
