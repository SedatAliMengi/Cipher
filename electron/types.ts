// Data passed between the window and the main process. Types only, so the interface can import it too.
import type { AiDataResult } from './aiData'
import type { CombinedResult } from './combine'
import type { DataKind } from './dataKinds'
import type { Pair } from './formats'

export type SourceRef = { kind: 'file'; path: string; name: string } | { kind: 'url'; url: string; name: string }

export type DocumentMode = 'knowledge-base' | 'student-summary' | 'academic-research' | 'analytics'
export type Mode = DocumentMode | 'ai-data'

export type ProcessOptions = {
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

// --- Results of the four document modes --------------------------------------------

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
  authors: string[]
  year: string
  hypothesis: string
  research_type: string
  methodology: string
  sample_and_data: string
  findings: string
  key_results: { result: string; quote: string }[]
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
export type DocumentData = KnowledgeBase | StudentSummary | AcademicResearch | Analytics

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
  // Files that couldn't be processed, for batches
  failed?: number
}

// What lists show: everything except the content
export type RunSummary = RunBase & { kind: RunKind }

export type Run = RunBase & {
  // How the document was read, e.g. "Read as: PDF text"
  note?: string
  // The document's text, for the training entry of a single document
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
  exportRun: (id: string) => Promise<{ success: boolean; filePath?: string }>

  updatePairs: (id: string, edits: PairEdits) => Promise<DatasetRun>
  combineRuns: (ids: string[], title: string) => Promise<RunSummary>
  pickDatasets: () => Promise<string[]>
  importDatasets: (paths: string[]) => Promise<ImportResult>

  getSettings: () => Promise<Settings>
  saveSettings: (settings: Settings) => Promise<Settings>
  getAppInfo: () => Promise<AppInfo>
  openDataFolder: () => Promise<void>
}
