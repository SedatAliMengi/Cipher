import { parseMarkdown, type Span } from '../../../electron/markdownParts'
import type { Heading } from './Outline'

// A long text is cut into slices, so only the ones near the screen have to be read as Markdown and drawn.
// `first` is the number of headings before this slice, `height` about how many pixels it will take.
export type Slice = { text: string; headings: Heading[]; first: number; height: number }

const SIZE = 6_000
// Without an empty line to cut at, a slice still ends here
const MAX = 9_000
// What a line costs besides its characters: a table of short rows is slower to draw than a paragraph
const LINE = 40
const LETTERS_IN_LINE = 75
const LINE_HEIGHT = 31

const FENCE = /^\s*(`{3,}|~{3,})/

export const plain = (spans: Span[]) => spans.map((s) => s.text).join('')

export function cutText(text: string): Slice[] {
  const slices: Slice[] = []
  let lines: string[] = []
  let length = 0
  let height = 0
  let headings: Heading[] = []
  let first = 0
  // What the current line is inside of: the mark that opened a code block, or the first two lines of a table
  let fence = ''
  let table: string[] = []

  const add = (line: string) => {
    lines.push(line)
    length += line.length + LINE
    height += Math.ceil(line.length / LETTERS_IN_LINE) * LINE_HEIGHT
  }
  const cut = () => {
    if (fence) lines.push(fence)
    slices.push({ text: lines.join('\n'), headings, first, height })
    first += headings.length
    headings = []
    lines = []
    length = 0
    height = 0
    // An open code block or table goes on in the next slice
    for (const line of fence ? [fence] : table) add(line)
  }

  let previous = ''
  for (const line of text.replace(/\r\n?/g, '\n').split('\n').flatMap(pieces)) {
    const blank = !line.trim()
    if (blank) table = []
    if (length && (length + line.length > MAX || (blank && !fence && length > SIZE))) cut()
    const mark = FENCE.exec(line)?.[1]
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length && line.trim() === mark) fence = ''
    } else if (mark) {
      fence = mark
    } else if (/^ {0,3}#/.test(line)) {
      const [part] = parseMarkdown(line)
      if (part?.type === 'heading') headings.push({ label: plain(part.spans), level: part.level })
    } else if (line.includes('|') && line.includes('-') && previous.includes('|') && /^[\s:|-]+$/.test(line)) {
      table = [previous, line]
    }
    add(line)
    previous = line
  }
  if (lines.length) {
    fence = ''
    cut()
  }
  return slices
}

// One endless line, cut between words
function pieces(line: string): string[] {
  const found: string[] = []
  let at = 0
  while (line.length - at > MAX) {
    const space = line.lastIndexOf(' ', at + SIZE)
    const end = space > at ? space : at + SIZE
    found.push(line.slice(at, end))
    at = end
  }
  found.push(line.slice(at))
  return found
}
