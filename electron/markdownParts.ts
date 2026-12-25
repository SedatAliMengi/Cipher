// Reads Markdown into simple parts, for the pages of a Word or PDF file and for the clean text page.
// Documents can be a million characters, so nothing here may look ahead over the whole text for every mark.
// No Node imports, so the interface can use this too.

// A line break inside a span is a real one
export type Span = { text: string; bold?: boolean; italic?: boolean; code?: boolean; href?: string }
// `number` only for numbered items. `depth` starts at 0.
export type ListItem = { spans: Span[]; depth: number; number?: number }
export type MarkdownPart =
  | { type: 'heading'; level: number; spans: Span[] }
  | { type: 'paragraph'; spans: Span[] }
  | { type: 'quote'; spans: Span[] }
  | { type: 'list'; items: ListItem[] }
  // Every row has as many cells as the head
  | { type: 'table'; head: Span[][]; rows: Span[][][] }
  | { type: 'code'; text: string }
  | { type: 'rule' }

const FENCE = /^\s*(`{3,}|~{3,})([^`]*)$/
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+|$)/
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/
const UNDERLINE = /^ {0,3}(=+|-+)[ \t]*$/
const TABLE_LINE = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/
const QUOTE = /^(?:[ \t]*>)+ ?/
const ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])(?:[ \t]+|$)/

const MAX_DEPTH = 8

export function parseMarkdown(markdown: string): MarkdownPart[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  const parts: MarkdownPart[] = []
  let at = 0
  while (at < lines.length) {
    const line = lines[at]
    if (!line.trim()) {
      at++
      continue
    }
    const fence = FENCE.exec(line)
    if (fence) {
      const code: string[] = []
      for (at++; at < lines.length && !isFenceEnd(lines[at], fence[1]); at++) code.push(lines[at])
      at++
      parts.push({ type: 'code', text: code.join('\n') })
      continue
    }
    const heading = HEADING.exec(line)
    if (heading) {
      const title = line.slice(heading[0].length).trim().replace(/(^|[ \t])#+$/, '')
      if (title) parts.push({ type: 'heading', level: heading[1].length, spans: parseInline(title) })
      at++
      continue
    }
    if (RULE.test(line)) {
      parts.push({ type: 'rule' })
      at++
      continue
    }
    if (startsTable(lines, at)) {
      const found: string[][] = [cellsOf(line)]
      for (at += 2; at < lines.length && lines[at].includes('|'); at++) found.push(cellsOf(lines[at]))
      parts.push(tableOf(found))
      continue
    }
    if (QUOTE.test(line)) {
      const quoted: string[] = []
      for (; at < lines.length && QUOTE.test(lines[at]); at++) quoted.push(lines[at].replace(QUOTE, ''))
      for (const part of parseMarkdown(quoted.join('\n'))) parts.push(part.type === 'paragraph' ? { ...part, type: 'quote' } : part)
      continue
    }
    if (ITEM.test(line)) {
      const list = readList(lines, at)
      parts.push({ type: 'list', items: list.items })
      at = list.next
      continue
    }

    const text = [line]
    for (at++; at < lines.length && lines[at].trim(); at++) {
      const underline = text.length === 1 && UNDERLINE.exec(lines[at])
      if (underline) break
      if (startsBlock(lines, at)) break
      text.push(lines[at])
    }
    const underline = text.length === 1 && at < lines.length && UNDERLINE.exec(lines[at])
    if (underline) at++
    parts.push(underline ? { type: 'heading', level: underline[1][0] === '=' ? 1 : 2, spans: parseInline(line.trim()) } : { type: 'paragraph', spans: parseInline(joinLines(text)) })
  }
  return parts
}

const isFenceEnd = (line: string, fence: string) => {
  const mark = line.trim()
  return mark.length >= fence.length && mark === fence[0].repeat(mark.length)
}

const startsTable = (lines: string[], at: number) =>
  lines[at].includes('|') && at + 1 < lines.length && lines[at + 1].includes('-') && lines[at + 1].includes('|') && TABLE_LINE.test(lines[at + 1])

// What ends a paragraph without an empty line. A number does only when it's 1, so a line that begins with "1986. " stays text.
function startsBlock(lines: string[], at: number): boolean {
  const line = lines[at]
  if (FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || startsTable(lines, at)) return true
  const item = ITEM.exec(line)
  return !!item && line.trim() !== item[2] && (!/\d/.test(item[2]) || parseInt(item[2]) === 1)
}

// Lines of a paragraph run on, except after two spaces or a backslash
function joinLines(lines: string[]): string {
  return lines
    .map((line, i) => {
      const text = line.trim()
      if (i === lines.length - 1) return text
      if (text.endsWith('\\') && !text.endsWith('\\\\')) return `${text.slice(0, -1)}\n`
      return line.endsWith('  ') ? `${text}\n` : `${text} `
    })
    .join('')
    .replace(/ \n/g, '\n')
}

// A flat list: how deep an item is follows from how far it's indented compared with the ones before it
function readList(lines: string[], start: number): { items: ListItem[]; next: number } {
  const items: { text: string[]; depth: number; number?: number }[] = []
  const indents: number[] = []
  const numbers: (number | undefined)[] = []
  let at = start
  while (at < lines.length) {
    const line = lines[at]
    const item = RULE.test(line) ? null : ITEM.exec(line)
    if (item) {
      const indent = widthOf(item[1])
      while (indents.length && indent < indents[indents.length - 1]) indents.pop()
      // One space more is a sloppy list, not a deeper one
      if (!indents.length || indent >= indents[indents.length - 1] + 2) indents.push(indent)
      const depth = Math.min(indents.length - 1, MAX_DEPTH)
      numbers.length = depth + 1
      const written = /\d/.test(item[2]) ? parseInt(item[2]) : undefined
      const previous = numbers[depth]
      const number = written === undefined ? undefined : previous === undefined ? written : Math.max(written, previous + 1)
      numbers[depth] = number
      items.push({ text: [checkbox(line.slice(item[0].length))], depth, number })
      at++
    } else if (!line.trim()) {
      // An empty line only ends the list when what follows isn't part of it
      let next = at + 1
      while (next < lines.length && !lines[next].trim()) next++
      const more = next < lines.length && !RULE.test(lines[next]) && !FENCE.test(lines[next]) && (ITEM.test(lines[next]) || /^(?: {2,}|\t)/.test(lines[next]))
      if (!more) return { items: items.map(toItem), next }
      if (!ITEM.test(lines[next])) items[items.length - 1].text.push('\\')
      at = next
    } else if (startsBlock(lines, at)) {
      break
    } else {
      items[items.length - 1].text.push(line)
      at++
    }
  }
  return { items: items.map(toItem), next: at }
}

const toItem = ({ text, depth, number }: { text: string[]; depth: number; number?: number }): ListItem => ({
  spans: parseInline(joinLines(text)),
  depth,
  ...(number !== undefined && { number }),
})

const widthOf = (indent: string) => [...indent].reduce((width, c) => width + (c === '\t' ? 4 : 1), 0)
const checkbox = (text: string) => text.replace(/^\[([ xX])\] /, (_, mark) => (mark === ' ' ? '☐ ' : '☑ '))

function cellsOf(line: string): string[] {
  const cells = line.trim().split(/(?<!\\)\|/)
  if (!cells[0].trim()) cells.shift()
  if (cells.length && !cells[cells.length - 1].trim()) cells.pop()
  return cells.map((cell) => cell.trim())
}

function tableOf([head, ...rows]: string[][]): MarkdownPart {
  // A lone "|" has no cells at all
  const columns = rows.reduce((most, row) => Math.max(most, row.length), Math.max(head.length, 1))
  const full = (row: string[]) => Array.from({ length: columns }, (_, i) => parseInline(row[i] ?? ''))
  return { type: 'table', head: full(head), rows: rows.map(full) }
}

// --- Bold, italic, code and links ---------------------------------------------------

const SPECIAL = /[\\`*_[<!]/g
const LINK = /\[([^[\]]{0,1000})\]\(<?([^\s()<>]{0,2000}(?:\([^\s()]{0,2000}\)[^\s()<>]{0,2000})*)>?(?:[ \t]+"[^"]{0,500}")?\)/y
const BARE_LINK = /<((?:https?:\/\/|mailto:)[^\s<>]{1,2000})>/y
const BREAK = /<br[ \t]*\/?>[ \t]*/iy

type Mark = { mark: string; opens: boolean; closes: boolean; role?: 'open' | 'close' }
type Token = Span | Mark
const isMark = (token: Token): token is Mark => 'mark' in token

export function parseInline(text: string): Span[] {
  const tokens: Token[] = []
  // Backtick runs known to have no partner further on
  const lonely = new Set<number>()
  let plain = ''
  let at = 0
  const flush = () => {
    if (plain) tokens.push({ text: plain })
    plain = ''
  }
  while (at < text.length) {
    SPECIAL.lastIndex = at
    const next = SPECIAL.exec(text)?.index ?? text.length
    plain += text.slice(at, next)
    at = next
    if (at >= text.length) break
    const char = text[at]

    if (char === '\\') {
      const escaped = /[!-/:-@[-`{-~]/.test(text[at + 1] ?? '')
      plain += escaped ? text[at + 1] : char
      at += escaped ? 2 : 1
    } else if (char === '`') {
      const run = runLength(text, at)
      const end = lonely.has(run) ? -1 : closingBackticks(text, at + run, run)
      if (end < 0) {
        lonely.add(run)
        plain += text.slice(at, at + run)
        at += run
      } else {
        flush()
        const code = text.slice(at + run, end)
        tokens.push({ text: code.startsWith(' ') && code.endsWith(' ') && code.trim() ? code.slice(1, -1) : code, code: true })
        at = end + run
      }
    } else if (char === '*' || char === '_') {
      const run = runLength(text, at)
      const before = text[at - 1] ?? ' '
      const after = text[at + run] ?? ' '
      const inWord = char === '_' && isWord(before) && isWord(after)
      const opens = !/\s/.test(after) && !inWord && !(char === '_' && isWord(before))
      const closes = !/\s/.test(before) && !inWord && !(char === '_' && isWord(after))
      if (run > 3 || (!opens && !closes)) plain += text.slice(at, at + run)
      else {
        flush()
        tokens.push({ mark: text.slice(at, at + run), opens, closes })
      }
      at += run
    } else {
      // A link, a picture (its description stays), or just the character itself
      const picture = char === '!' && text[at + 1] === '['
      const from = picture ? at + 1 : at
      const link = char === '<' ? matchAt(BARE_LINK, text, at) : text[from] === '[' ? matchAt(LINK, text, from) : null
      const lineBreak = char === '<' && matchAt(BREAK, text, at)
      if (lineBreak) {
        plain += '\n'
        at += lineBreak[0].length
      } else if (link) {
        flush()
        const href = char === '<' ? link[1] : link[2]
        const shown = char === '<' ? [{ text: link[1].replace(/^mailto:/, '') }] : parseInline(link[1])
        tokens.push(...shown.map((span) => (picture || !/^(?:https?:\/\/|mailto:)/i.test(href) ? span : { ...span, href })))
        at = from + link[0].length
      } else {
        plain += char
        at++
      }
    }
  }
  flush()
  pairMarks(tokens)
  return toSpans(tokens)
}

// Each closing mark takes the nearest opening one like it. Marks opened in between lose their chance, so every mark is looked at once.
function pairMarks(tokens: Token[]) {
  const open: Mark[] = []
  const waiting: Record<string, number> = {}
  for (const token of tokens) {
    if (!isMark(token)) continue
    if (token.closes && waiting[token.mark]) {
      for (let opener = open.pop(); opener; opener = open.pop()) {
        waiting[opener.mark]--
        if (opener.mark !== token.mark) continue
        opener.role = 'open'
        token.role = 'close'
        break
      }
    } else if (token.opens) {
      open.push(token)
      waiting[token.mark] = (waiting[token.mark] ?? 0) + 1
    }
  }
}

function toSpans(tokens: Token[]): Span[] {
  const spans: Span[] = []
  let bold = 0
  let italic = 0
  for (const token of tokens) {
    if (isMark(token) && token.role) {
      const step = token.role === 'open' ? 1 : -1
      if (token.mark.length >= 2) bold += step
      if (token.mark.length !== 2) italic += step
      continue
    }
    const own = isMark(token) ? { text: token.mark } : token
    const span: Span = { ...own, ...(bold > 0 && { bold: true }), ...(italic > 0 && { italic: true }) }
    const last = spans[spans.length - 1]
    if (last && !last.bold === !span.bold && !last.italic === !span.italic && !last.code === !span.code && last.href === span.href) last.text += span.text
    else spans.push(span)
  }
  return spans
}

const isWord = (char: string) => /[\p{L}\p{N}]/u.test(char)

function runLength(text: string, at: number): number {
  let end = at
  while (text[end] === text[at]) end++
  return end - at
}

function closingBackticks(text: string, from: number, run: number): number {
  for (let at = text.indexOf('`', from); at >= 0; ) {
    const length = runLength(text, at)
    if (length === run) return at
    at = text.indexOf('`', at + length)
  }
  return -1
}

function matchAt(pattern: RegExp, text: string, at: number): RegExpExecArray | null {
  pattern.lastIndex = at
  return pattern.exec(text)
}
