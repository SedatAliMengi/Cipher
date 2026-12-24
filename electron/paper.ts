// A result laid out for paper: one title and a row of parts, which the Word, PDF and plain text files are all made from.
import { modeLabel } from '../src/lib/format'
import { paragraphs, text, type Block, type Doc } from '../src/screens/results/doc'
import { cardsOf } from '../src/screens/results/flashcards'
import { markdown } from '../src/screens/results/markdown'
import { optionLetter } from '../src/screens/results/quiz'
import { VIEWS } from '../src/screens/results/views'
import { parseMarkdown, type ListItem, type MarkdownPart, type Span } from './markdownParts'
import type { DocumentMode, Flashcard, QuizQuestion } from './types'

export type PaperPart =
  | Exclude<MarkdownPart, { type: 'heading' | 'paragraph' | 'list' }>
  | { type: 'heading'; level: number; spans: Span[]; newPage?: boolean }
  | { type: 'paragraph'; spans: Span[]; lead?: boolean }
  // The quote from the document that proves an item stands under it
  | { type: 'list'; items: (ListItem & { quote?: string })[] }
  | { type: 'questions'; items: QuizQuestion[] }
  | { type: 'cards'; items: Flashcard[] }

export type Paper = {
  mode: DocumentMode
  // Also the name in the file's properties, so it's there even when the page doesn't show it
  title: string
  showTitle: boolean
  // What the document calls itself when the person gave the result another name
  subtitle: string
  // "Simple summary"
  kind: string
  parts: PaperPart[]
}

const plain = (value: string): Span[] => [{ text: value }]
const oneLine = (value: string) => value.replace(/\s*\n\s*/g, ' ')
const bullets = (items: string[]): PaperPart => ({ type: 'list', items: items.map((item) => ({ spans: plain(oneLine(item)), depth: 0 })) })

export function paperOf(mode: DocumentMode, title: string, data: Record<string, unknown>): Paper {
  if (mode === 'plain-text') return cleanTextPaper(title, text(data.text))
  const page = VIEWS[mode](data)
  const parts: PaperPart[] = []
  if (page.lead) parts.push({ type: 'paragraph', spans: plain(page.lead), lead: true })
  if (mode === 'flashcards') {
    const items = cardsOf(data)
    if (items.length) parts.push({ type: 'cards', items })
  } else parts.push(...sectionParts(page))
  return {
    mode,
    title,
    showTitle: true,
    subtitle: page.title === title ? '' : page.title,
    kind: page.level ? `${modeLabel(mode)}, level: ${page.level.toLowerCase()}` : modeLabel(mode),
    parts,
  }
}

// Clean text is Markdown already and is given as it is
export function markdownOf(mode: DocumentMode, title: string, data: Record<string, unknown> | null): string {
  return mode === 'plain-text' ? `${text(data?.text)}\n` : markdown(title, VIEWS[mode](data ?? {}))
}

// The document's own first heading is the title; without one, no title is made up
function cleanTextPaper(title: string, markdown: string): Paper {
  const parts: PaperPart[] = parseMarkdown(markdown).flatMap((part) => (part.type === 'table' ? splitTable(part) : [part]))
  const first = parts[0]
  const own = first?.type === 'heading' && first.level === 1 ? first.spans.map((s) => s.text).join('') : ''
  return { mode: 'plain-text', title: own || title, showTitle: !!own, subtitle: '', kind: '', parts: own ? parts.slice(1) : parts }
}

// A page has room for so many columns, and Word can't even open a table with more than 63.
// A wider one continues in a table below it, with the first column again to tell the rows apart.
const MAX_COLUMNS = 12

function splitTable({ head, rows }: Extract<PaperPart, { type: 'table' }>): PaperPart[] {
  const tables: PaperPart[] = [{ type: 'table', head: head.slice(0, MAX_COLUMNS), rows: rows.map((row) => row.slice(0, MAX_COLUMNS)) }]
  for (let from = MAX_COLUMNS; from < head.length; from += MAX_COLUMNS - 1) {
    const columns = (row: Span[][]) => [row[0], ...row.slice(from, from + MAX_COLUMNS - 1)]
    tables.push({ type: 'table', head: columns(head), rows: rows.map(columns) })
  }
  return tables
}

const sectionParts = (page: Doc): PaperPart[] =>
  page.sections.flatMap(({ heading, block }): PaperPart[] => [
    // The answers are on a page of their own, to keep or to hand out later
    { type: 'heading', level: 1, spans: plain(heading), ...(block.type === 'answers' && { newPage: true }) },
    ...blockParts(block),
  ])

function blockParts(block: Block): PaperPart[] {
  switch (block.type) {
    case 'prose':
      return paragraphs(block.text).map((p) => ({ type: 'paragraph', spans: plain(p.trim()), ...(block.large && { lead: true }) }))
    case 'list':
    case 'references':
      return [bullets(block.items)]
    case 'facts':
      return [{ type: 'list', items: block.items.map((f) => ({ spans: plain(oneLine(f.text)), depth: 0, quote: oneLine(f.quote) })) }]
    case 'glossary':
      return block.items.map((d) => entry(d.term, d.definition))
    case 'details':
      return block.rows.map(([label, value]) => entry(label, value))
    case 'metrics': {
      const columns = [
        { name: 'Metric', of: block.rows.map((m) => plain(m.metric)) },
        { name: 'Value', of: block.rows.map((m) => [{ text: m.value, bold: true }]) },
        { name: 'Change', of: block.rows.map((m) => plain(m.change)) },
        { name: 'Context', of: block.rows.map((m) => plain(m.context)) },
      ].filter((column) => column.of.some(([span]) => span.text))
      return [{ type: 'table', head: columns.map((c) => plain(c.name)), rows: block.rows.map((_, i) => columns.map((c) => c.of[i])) }]
    }
    case 'datasets':
      return block.sets.flatMap(({ label, values }): PaperPart[] => {
        const pairs = values.map((value) => value.lastIndexOf(': ')).map((at, i) => (at > 0 ? [values[i].slice(0, at), values[i].slice(at + 2)] : null))
        if (pairs.every((pair) => pair !== null)) return [{ type: 'table', head: [plain(label), plain('Value')], rows: pairs.map((pair) => pair.map(plain)) }]
        return [{ type: 'heading', level: 2, spans: plain(label) }, bullets(values)]
      })
    case 'quiz':
      return [{ type: 'questions', items: block.items }]
    case 'answers':
      return [
        {
          type: 'list',
          items: block.items.map((q, i) => ({
            spans: [{ text: `${optionLetter(q.answer)}. ${q.options[q.answer]}`, bold: true }, ...(q.explanation ? plain(`\n${q.explanation}`) : [])],
            depth: 0,
            number: i + 1,
            quote: oneLine(q.quote),
          })),
        },
      ]
  }
}

function entry(term: string, definition: string): PaperPart {
  if (!term || !definition) return { type: 'paragraph', spans: [{ text: term || definition, bold: !!term }] }
  return { type: 'paragraph', spans: [{ text: /[.?!:]$/.test(term) ? term : `${term}:`, bold: true }, { text: ` ${definition}` }] }
}

// Many columns only fit on a page that lies on its side
export const isWide = (paper: Paper) => paper.parts.some((part) => part.type === 'table' && part.head.length > 7)

// How much of the page's width each column gets: enough for its longest word, and more when it holds more text
export function columnShares(rows: Span[][][]): number[] {
  const weights = rows[0].map((_, column) => {
    let word = 0
    let all = 0
    for (const row of rows) {
      const cell = joined(row[column])
      all = Math.max(all, cell.length)
      for (const part of cell.split(/\s+/)) word = Math.max(word, part.length)
    }
    return 4 + Math.min(word, 20) + Math.min(all, 60) * 0.4
  })
  const sum = weights.reduce((a, b) => a + b, 0)
  return weights.map((weight) => weight / sum)
}

// Whether the first letter belongs to a script written from right to left (Hebrew, Arabic and their relatives).
// The "A. " of a quiz option doesn't count.
export const isRtl = (value: string) => /^(?:[A-Z]\. )?[^\p{L}]*[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/u.test(value)

// --- Plain text --------------------------------------------------------------------

const MAX_TABLE_WIDTH = 100
const joined = (spans: Span[]) => spans.map((s) => s.text).join('')
const indented = (value: string, by: number) => value.replace(/\n/g, `\n${' '.repeat(by)}`)

export function plainTextOf(paper: Paper): string {
  const head = [paper.showTitle ? paper.title : '', paper.subtitle, paper.kind]
  return [...head, ...paper.parts.map(partText)].filter(Boolean).join('\n\n').concat('\n')
}

function partText(part: PaperPart): string {
  switch (part.type) {
    case 'heading':
      return `${part.newPage ? '\n' : ''}${joined(part.spans)}`
    case 'paragraph':
      return joined(part.spans)
    case 'quote':
      return `  ${indented(joined(part.spans), 2)}`
    case 'code':
      return part.text
    case 'rule':
      return '-'.repeat(40)
    case 'list':
      return part.items
        .map(({ spans, depth, number, quote }) => {
          const mark = `${'  '.repeat(depth)}${number === undefined ? '-' : `${number}.`} `
          return mark + indented(joined(spans), mark.length) + (quote ? `\n${' '.repeat(mark.length)}"${quote}"` : '')
        })
        .join('\n')
    case 'table':
      return tableText([part.head, ...part.rows].map((row) => row.map((cell) => oneLine(joined(cell)))))
    case 'questions':
      return part.items.map((q, i) => [`${i + 1}. ${q.question}`, ...q.options.map((o, n) => `   ${optionLetter(n)}. ${o}`)].join('\n')).join('\n\n')
    case 'cards':
      return part.items.map((c) => `${c.front}\n${c.back}`).join('\n\n')
  }
}

// Lined up in columns when that fits
function tableText(rows: string[][]): string {
  const widths = rows[0].map((_, column) => rows.reduce((most, row) => Math.max(most, row[column].length), 0))
  const fits = widths.reduce((sum, width) => sum + width + 3, 0) <= MAX_TABLE_WIDTH
  return rows.map((row) => row.map((cell, i) => (fits ? cell.padEnd(widths[i]) : cell)).join(' | ').trimEnd()).join('\n')
}
