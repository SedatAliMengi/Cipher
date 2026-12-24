// Data passed between the window and the main process. Types only, so the interface can import it too.
import type { AiDataResult } from './aiData'
import type { CombinedResult } from './combine'
import type { DataKind } from './dataKinds'
import type { DownloadFormat } from './downloads'
import type { Pair } from './formats'

export type SourceRef = { kind: 'file'; path: string; name: string } | { kind: 'url'; url: string; name: string }

// Everything that turns one document into one result. 'plain-text' only needs Claude for scans and images.
export type DocumentMode = 'knowledge-base' | 'student-summary' | 'academic-research' | 'analytics' | 'flashcards' | 'quiz' | 'plain-text'
export type Mode = DocumentMode | 'ai-data'

// How many flashcards or quiz questions to make
export type Amount = 'few' | 'normal' | 'many'

export type ProcessOptions = {
  // Flashcards and quiz
  amount: Amount
  // Convert to AI Data: a second Claude pass checks every pair
  review: boolean
  // Convert to AI Data: reworded questions, wrong-answer (preference) pairs and conversations
  extras: boolean
  // Convert to AI Data: which recipe to use; 'auto' picks one for every passage
  content: DataKind | 'auto'
  // Convert to AI Data: up to 12 pairs per passage instead of 6
  thorough: boolean
  // Read PDFs with Claude so images, charts and tables are included (scanned PDFs always are)
  readVisuals: boolean
}

// Dropped or chosen paths, sorted out: readable files, names Cipher can't read, and folders with too many files to take them all
export type ExpandedPaths = { files: string[]; unsupported: string[]; truncated: string[] }

export type Progress = { label: string; done: number; total: number }

export type FileNote = { file: string; reason: string }

// --- Results of the document modes -------------------------------------------------

export type Definition = { term: string; definition: string }
export type Entity = { name: string; type: string; role: string }
// Results saved before December 2026 have plain texts in key_facts and miss the newer fields, so the pages read everything loosely.
// A quote is empty when it couldn't be found in the document.
export type KnowledgeBase = {
  main_topic: string
  summary: string
  key_facts: { fact: string; quote: string }[]
  key_concepts: Definition[]
  entities: Entity[]
  connections_to_other_topics: string[]
  questions_raised: string[]
}
export type StudentSummary = {
  title: string
  difficulty_level: 'Beginner' | 'Intermediate' | 'Advanced'
  one_liner: string
  summary: string
  why_it_matters: string
  comparison: string
  key_points: string[]
  common_mixups: string[]
  definitions: Definition[]
}
export type AcademicResearch = {
  title: string
  research_type: string
  authors: string[]
  year: string
  overview: string
  explanation: { heading: string; text: string }[]
  key_terms: Definition[]
  key_results: { result: string; quote: string }[]
  debates: string[]
  // Empty unless the document itself reports a study, like limitations and future_research
  hypothesis: string
  methodology: string
  sample_and_data: string
  findings: string
  implications: string
  key_figures: string[]
  citations: string[]
  limitations: string
  future_research: string
}
export type Analytics = {
  document_type: string
  headline: string
  period: string
  key_metrics: { metric: string; value: string; change: string; context: string }[]
  trends: string[]
  patterns: string[]
  anomalies: string[]
  data_sources: string[]
  insights: string[]
  visualizable_data: { label: string; values: string[] }[]
}
// `quote` is the sentence in the document that proves the answer
export type Flashcard = { front: string; back: string; topic: string; quote: string }
export type Flashcards = { title: string; cards: Flashcard[] }
// `answer` is the position of the right option. True-or-false questions have the options "True" and "False" (in the document's language).
export type QuizQuestion = { question: string; options: string[]; answer: number; explanation: string; topic: string; quote: string }
export type Quiz = { title: string; questions: QuizQuestion[] }
// `text` is Markdown
export type CleanText = { title: string; text: string; words: number }
export type DocumentData = KnowledgeBase | StudentSummary | AcademicResearch | Analytics | Flashcards | Quiz | CleanText

export type BatchItem = { name: string; method: string; text: string; data: DocumentData }
export type BatchResult = { mode: DocumentMode; items: BatchItem[]; failures: FileNote[] }

// --- The library: every finished run is saved on this computer -----------------------

export type RunKind = 'document' | 'batch' | 'ai-data' | 'combined'

type RunBase = {
  id: string
  mode: Mode
  // Where it came from: a run on documents, datasets combined in Cipher, or an imported ZIP
  origin: 'run' | 'combined' | 'imported'
  title: string
  // File names or links
  sources: string[]
  createdAt: string
  updatedAt: string
  // What Claude charged for this run in US dollars; null when it isn't known (imported, or a model without a known price)
  costUsd: number | null
  // Question-answer pairs, for datasets
  pairs?: number
  // Files without a result, for batches, and how many of those were never started because the job ended early
  failed?: number
  skipped?: number
}

// What lists show: everything except the content
export type RunSummary = RunBase & { kind: RunKind }

export type Run = RunBase & {
  // How the document was read, e.g. "Read as: PDF text"
  note?: string
  // The document's text as it was read. Empty for batches, and for clean text, which already is the text.
  sourceText: string
} & (
    | { kind: 'document'; mode: DocumentMode; data: DocumentData }
    | { kind: 'batch'; mode: DocumentMode; data: BatchResult }
    | { kind: 'ai-data'; data: AiDataResult }
    | { kind: 'combined'; data: CombinedResult }
  )

export type DatasetRun = Extract<Run, { kind: 'ai-data' | 'combined' }>

// Changes to a dataset's pairs, matched by id. `restore` puts removed pairs back (undo).
export type PairEdits = { update?: Pair[]; remove?: string[]; restore?: Pair[] }

export type ImportResult = { runs: RunSummary[]; failures: FileNote[] }

export type Estimate = {
  // Expected Claude cost in US dollars; null when the model's price isn't known
  costUsd: number | null
  // Things the number can't be sure about, one sentence each
  notes: string[]
}

export type Settings = { defaultMode: Mode; options: ProcessOptions }

export type AppInfo = {
  version: string
  model: string
  hasApiKey: boolean
  dataFolder: string
  // Everything Claude has charged through Cipher since the library was added, failed and stopped jobs included
  spentUsd: number
}

// Everything the window can ask the main process to do (window.cipher)
export type CipherApi = {
  getFilePath: (file: File) => string
  pickSources: (kind: 'files' | 'folder') => Promise<ExpandedPaths>
  expandPaths: (paths: string[]) => Promise<ExpandedPaths>

  estimate: (sources: SourceRef[], mode: Mode, options: ProcessOptions) => Promise<Estimate>
  // Runs, saves the result in the library and returns it
  process: (sources: SourceRef[], mode: Mode, options: ProcessOptions) => Promise<RunSummary>
  stop: () => Promise<void>
  onProgress: (callback: (progress: Progress) => void) => () => void

  listRuns: () => Promise<RunSummary[]>
  getRun: (id: string) => Promise<Run>
  renameRun: (id: string, title: string) => Promise<RunSummary>
  // Deleting moves a run to Cipher's own trash folder, where it stays for 30 days
  deleteRun: (id: string) => Promise<void>
  restoreRun: (id: string) => Promise<RunSummary>
  // The whole run as a ZIP; how datasets are exported
  exportRun: (id: string) => Promise<{ success: boolean; filePath?: string }>
  // One document in a format people can open. In a batch, `item` picks a file; without it every file is saved, together in a ZIP.
  downloadRun: (id: string, format: DownloadFormat, item?: number) => Promise<{ success: boolean; filePath?: string }>
  // Shows the file saved last in its folder
  showLastDownload: () => Promise<void>

  updatePairs: (id: string, edits: PairEdits) => Promise<DatasetRun>
  combineRuns: (ids: string[], title: string) => Promise<RunSummary>
  pickDatasets: () => Promise<string[]>
  importDatasets: (paths: string[]) => Promise<ImportResult>

  getSettings: () => Promise<Settings>
  saveSettings: (settings: Settings) => Promise<Settings>
  getAppInfo: () => Promise<AppInfo>
  openDataFolder: () => Promise<void>
}
