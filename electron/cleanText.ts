// Clean text: a file's text as tidy Markdown, made on this computer. Only scans, images and PDFs with visuals go to Claude.
import fs from 'fs'
import path from 'path'
import { convert } from 'html-to-text'
import mammoth from 'mammoth'
import { UNSPACED } from './evidence'
import {
  attr, decodeHtml, decodeText, download, extractImage, extractPdf, extractSource, junkClasses, markdownTable, paragraphs, readChapters, readSheets, readSlides, readText,
  type ExtractContext, type Extracted,
} from './extract'
import { HEADING_MARK, pagesToMarkdown } from './pdfText'
import type { CleanText, SourceRef } from './types'

type Read = Extracted & { title?: string }

const MAX_ROWS = 50_000
const MAX_TITLE = 150

// An empty title means the document has none, and the file's name has to do
export async function readCleanText(source: SourceRef, ctx: ExtractContext): Promise<{ data: CleanText; method: string; gap?: string }> {
  ctx.onProgress('Reading the file…', 0, 1)
  const { text: raw, method, gap, title } = source.kind === 'url' ? await readLink(source.url, ctx) : await readFile(source, ctx)
  const text = tidyMarkdown(raw)
  ctx.onProgress('Finished', 1, 1)
  const words = countWords(text)
  return { data: { title: (title || firstHeading(text)).slice(0, MAX_TITLE), text, words }, method, gap }
}

async function readFile(source: Extract<SourceRef, { kind: 'file' }>, ctx: ExtractContext): Promise<Read> {
  switch (path.extname(source.path).toLowerCase()) {
    case '.pdf':
      return readPdf(await fs.promises.readFile(source.path), ctx)
    case '.docx':
      return { text: await wordToMarkdown(source.path), method: 'Word document' }
    case '.pptx':
      return { ...slidesToMarkdown(await readSlides(source.path)), method: 'PowerPoint slides and notes' }
    case '.xlsx': {
      const { sheets, truncated } = await readSheets(source.path, MAX_ROWS, true)
      const filled = sheets.filter(({ rows }) => rows.length)
      return { text: filled.map(({ name, rows }) => `## ${escape(name)}\n\n${table(rows)}`).join('\n\n'), method: `Excel workbook${truncated ? FIRST_ROWS : ''}` }
    }
    case '.csv': {
      const rows = parseCsv(await readText(source.path))
      return { text: rows.length ? table(rows.slice(0, MAX_ROWS)) : '', method: `CSV file${rows.length > MAX_ROWS ? FIRST_ROWS : ''}` }
    }
    case '.epub': {
      const { title, chapters } = await readChapters(source.path)
      return { text: chapters.map(htmlToMarkdown).filter(Boolean).join('\n\n'), method: 'EPUB book', title }
    }
    case '.html':
    case '.htm':
      return { ...readHtml(decodeHtml(await fs.promises.readFile(source.path))), method: 'HTML file' }
    case '.txt':
      return { text: textToMarkdown(await readText(source.path)), method: 'text file' }
    default: {
      // Markdown is what it should be already, and images are read by Claude, which writes Markdown
      const read = await extractSource(source, ctx)
      return { ...read, text: withoutPageLines(read.text) }
    }
  }
}

const FIRST_ROWS = ` (only the first ${MAX_ROWS.toLocaleString('en-US')} rows)`

async function readLink(url: string, ctx: ExtractContext): Promise<Read> {
  const { bytes, type, charset } = await download(url, ctx)
  if (type === 'application/pdf') return readPdf(bytes, ctx)
  if (type.startsWith('image/')) return extractImage(bytes, ctx)
  if (type.includes('html')) return { ...readHtml(decodeHtml(bytes, charset)), method: 'web page' }
  return { text: textToMarkdown(decodeText(bytes, charset)), method: 'web page' }
}

async function readPdf(bytes: Buffer, ctx: ExtractContext): Promise<Read> {
  const read = await extractPdf(bytes, ctx, (pages) => layoutToMarkdown(pagesToMarkdown(pages)))
  return { ...read, text: withoutPageLines(read.text) }
}

// Claude starts every page it reads with a line like "--- Page 3 ---"
const withoutPageLines = (text: string) => text.replace(/^-{3} Page \d+ -{3}[^\S\n]*$/gm, '')

// --- The last step for everything -------------------------------------------------

const FENCE = /^\s*(```|~~~)/

// Blank lines, spaces at line ends and invisible characters. Code is left alone.
function tidyMarkdown(text: string): string {
  let inCode = false
  const lines = text.replace(/\r\n?/g, '\n').replace(/[\u00ad\u200b\ufeff]/g, '').split('\n')
  // Settings some note apps keep above the text
  const end = lines[0]?.trim() === '---' ? lines.indexOf('---', 1) : -1
  const meta = end > 0 && lines.slice(1, end).every((line) => /^\s|^$|^[\w-]+:|^- /.test(line)) ? end + 1 : 0

  const tidied: string[] = []
  for (const line of lines.slice(meta)) {
    if (FENCE.test(line)) inCode = !inCode
    if (inCode) {
      tidied.push(line)
      continue
    }
    const last = tidied[tidied.length - 1] ?? ''
    // "Title" with a row of = or - under it is a heading as well
    if (/^(=+|-{2,})\s*$/.test(line) && /^[^\s#>|*+-]/.test(last) && !tidied[tidied.length - 2]?.trim()) {
      tidied[tidied.length - 1] = `${line[0] === '=' ? '#' : '##'} ${last.trim()}`
      continue
    }
    // Two spaces at the end of a line are a line break
    const kept = line.replace(/[^\S\n]+$/, (spaces) => (spaces.length > 1 && line.trim() ? '  ' : ''))
    if (kept || last) tidied.push(kept.replace(/\u00a0/g, ' '))
  }
  return tidied.join('\n').trim()
}

function firstHeading(text: string): string {
  const heading = /^# +(.+?)[ #]*$/m.exec(text)?.[1] ?? ''
  return heading.replace(/\\(?=[\\*_`#>|])|\*\*|__|`/g, '').trim()
}

function countWords(text: string): number {
  const unspaced = text.match(UNSPACED)?.length ?? 0
  return unspaced + text.replace(UNSPACED, ' ').split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length
}

// Characters that would turn into formatting. An underscore inside a word is harmless.
function escape(text: string): string {
  return text.replace(/\\(?=[\\*_`#>|])|[*`]|(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, '\\$&').replace(/^(?=#{1,6}\s|>)/gm, '\\')
}

// Without the columns that are empty all the way down
function table(rows: string[][]): string {
  const width = rows.reduce((widest, row) => Math.max(widest, row.length), 0)
  const used = Array.from({ length: width }, (_, i) => i).filter((i) => rows.some((row) => row[i]?.trim()))
  return markdownTable(rows.map((row) => used.map((i) => escape((row[i] ?? '').trim()))))
}

// --- Plain text and PDFs, where lines are all there is ----------------------------

const BULLET = /^\s*(?:[•●▪■◆►‣∙·*-]|([○◦▫□⁃])|o(?=\t))\s+(?=\S)/
const NUMBER = /^\s*(\d{1,3})[.)]\s+(?=\S)/
// "(a)", "iv)" and "2.1 Payment": clauses that keep their own line
const CLAUSE = /^\s*(?:\(?(?:[a-z]|[ivx]{1,4})\)\s|\d{1,3}(?:\.\d{1,3})+\.?\s+\p{Lu})/iu
const SENTENCE_END = /[.!?:;…]["'”’»)\]]*$/

const isHeading = (line: string) => line.startsWith(HEADING_MARK)

// A text file, whose lines may end at a fixed width or only where a paragraph does. It can hold Markdown already.
function textToMarkdown(text: string): string {
  const clean = text.replace(/\r\n?/g, '\n').replace(/^(#{1,6}) (.*)$/gm, (_, marks, title) => `\n${HEADING_MARK.repeat(marks.length)} ${title}\n`)
  const blocks = clean.split(/\n[^\S\n]*\n/).map((block) => block.split('\n').filter((line) => line.trim()))
  const width = usualWidth(blocks.flat())
  // At a fixed width most lines are about equally long and stop in the middle of a sentence. Short ones (lists, addresses) say nothing.
  const ends = blocks.flatMap((lines) => lines.slice(0, -1)).filter((line) => line.length >= 0.4 * width)
  const full = ends.filter((line) => line.length >= 0.7 * width)
  const isWrapped = width >= 50 && width <= 100 && full.length > 0.6 * ends.length && full.filter((line) => SENTENCE_END.test(line.trim())).length < 0.5 * full.length
  // Code and tables in Markdown can't be taken apart by lines
  if (/^\s*(```|~~~|\|)/m.test(text)) return text
  return blocksToMarkdown(blocks, isWrapped ? width : Infinity, (line) => line)
}

// The text of a PDF: every line ends where the page did, and tabs stand between the cells of a table
function layoutToMarkdown(text: string): string {
  const { rest, tables } = takeTables(text)
  const blocks = rest.split(/\n\s*\n/).map((block) => block.split('\n').filter((line) => line.trim()))
  const joined = joinSplitParagraphs(blocks.filter((block) => block.length))
  const known = new Set((text.match(/\p{L}+(?:-\p{L}+)+/gu) ?? []).map((word) => word.toLowerCase()))
  const markdown = blocksToMarkdown(joined, usualWidth(joined.flat()), escape, known)
  return markdown.replace(/\u0000(\d+)\u0000/g, (_, i) => tables[Number(i)])
}

// A tenth of the text is in lines at least this long, so a few very long ones don't count
function usualWidth(lines: string[]): number {
  const lengths = lines.map((line) => line.trim().length).sort((a, b) => b - a)
  let left = lengths.reduce((total, length) => total + length, 0) / 10
  return lengths.find((length) => (left -= length) <= 0) ?? 0
}

// Rows with the same number of cells become a table; a mark holds their place
function takeTables(text: string): { rest: string; tables: string[] } {
  const tables: string[] = []
  const kept: string[] = []
  let rows: { line: string; cells: string[] }[] = []
  let blanks = 0
  const finish = () => {
    const width = rows[0]?.cells.length ?? 0
    const isTable = rows.length >= (width > 2 ? 2 : 3) && rows.every(({ cells }) => cells.every((cell) => cell.length <= 80))
    if (isTable) {
      kept.push('', `\u0000${tables.length}\u0000`, '')
      tables.push(table(rows.map((row) => row.cells)))
    } else for (const { line } of rows) kept.push(line)
    for (; blanks; blanks--) kept.push('')
    rows = []
  }
  for (const line of text.split('\n')) {
    const cells = line.trim().split(/\s*\t\s*/)
    const isRow = cells.length > 1 && !BULLET.test(line) && !NUMBER.test(line) && !isHeading(line)
    if (!line.trim() && rows.length && !blanks) {
      blanks++
      continue
    }
    if (!isRow || cells.length !== rows[0]?.cells.length) finish()
    if (isRow) {
      blanks = 0
      rows.push({ line, cells })
    } else kept.push(line)
  }
  finish()
  return { rest: kept.join('\n'), tables }
}

// A paragraph that runs on after the end of a page or column
function joinSplitParagraphs(blocks: string[][]): string[][] {
  const joined: string[][] = []
  for (const block of blocks) {
    const last = joined[joined.length - 1]
    const runsOn = last && !isHeading(last[0]) && !last[0].startsWith('\u0000') && !SENTENCE_END.test(last[last.length - 1].trim()) && /^\p{Ll}/u.test(block[0].trim()) && !BULLET.test(block[0]) && !CLAUSE.test(block[0])
    if (runsOn) joined[joined.length - 1] = last.concat(block)
    else joined.push([...block])
  }
  return joined
}

type Piece = { kind: 'text' | 'item'; text: string }

// width: how long a line is when it only ended because the page did; Infinity when no line does.
// hyphenated: words that have a hyphen of their own somewhere in the document
function blocksToMarkdown(blocks: string[][], width: number, write: (text: string) => string, hyphenated = new Set<string>()): string {
  const pieces: Piece[] = []
  for (const lines of blocks) {
    if (!lines.length) continue
    if (isHeading(lines[0]) || lines[0].startsWith('\u0000')) {
      const isTable = lines[0].startsWith('\u0000')
      pieces.push({ kind: 'text', text: isTable ? lines[0] : `${'#'.repeat(lines[0].lastIndexOf(HEADING_MARK) + 1)} ${write(lines[0].slice(lines[0].lastIndexOf(HEADING_MARK) + 1).trim())}` })
      for (const piece of toPieces(lines.slice(1), width, write, hyphenated)) pieces.push(piece)
    } else for (const piece of toPieces(lines, width, write, hyphenated)) pieces.push(piece)
  }
  return pieces.map(({ kind, text }, i) => (i ? (kind === 'item' && pieces[i - 1].kind === 'item' ? '\n' : '\n\n') : '') + text).join('')
}

function toPieces(lines: string[], width: number, write: (text: string) => string, hyphenated: Set<string>): Piece[] {
  // A narrow column has shorter lines than the rest of the document
  const full = 0.6 * lines.reduce((longest, line) => Math.max(longest, line.trim().length), 0.6 * width)
  // The text of a piece grows line by line, so it is kept in parts until the end
  const pieces: { kind: Piece['kind']; mark: string; parts: string[] }[] = []
  let hasBullets = false
  let before = ''
  for (const raw of lines) {
    const line = raw.trim()
    const last = pieces[pieces.length - 1]
    const wraps = !!last && width !== Infinity && (before.length >= full || /^\p{Ll}/u.test(line))
    const bullet = BULLET.exec(raw)
    const number = NUMBER.exec(raw)
    // A wrapped line can start with a number by chance
    const isNumbered = number && (!wraps || SENTENCE_END.test(before) || last.mark === `${Number(number[1]) - 1}. `)
    if (bullet) {
      const isSmaller = !!bullet[1] || /^\s*o\t/.test(raw)
      if (!isSmaller) hasBullets = true
      pieces.push({ kind: 'item', mark: isSmaller && hasBullets ? '  - ' : '- ', parts: [raw.slice(bullet[0].length).trim()] })
    } else if (isNumbered) pieces.push({ kind: 'item', mark: `${number[1]}. `, parts: [raw.slice(number[0].length).trim()] })
    else if (!last || CLAUSE.test(raw)) pieces.push({ kind: 'text', mark: '', parts: [line] })
    else if (wraps) addWrapped(last.parts, line, hyphenated)
    // Lines that ended on purpose: long ones are paragraphs, short ones an address or a verse
    else if (Math.max(before.length, line.length) > 80) pieces.push({ kind: 'text', mark: '', parts: [line] })
    else last.parts.push(`\n${line}`)
    before = line
  }
  return pieces.map(({ kind, mark, parts }) => ({
    kind,
    text: mark + write(parts.join('').replace(/[^\S\n]+/g, ' ')).replace(/\n/g, `  \n${' '.repeat(mark.length)}`),
  }))
}

// "environ-" and "ment" are one word, unless the document writes it with a hyphen elsewhere
function addWrapped(parts: string[], next: string, hyphenated: Set<string>) {
  const last = parts[parts.length - 1]
  const [, start] = /(\p{L}+)-$/u.exec(last) ?? []
  const [end] = /^\p{Ll}+/u.exec(next) ?? []
  const isSplit = last.endsWith('\u00ad') || (start && end)
  if (isSplit && !hyphenated.has(`${start}-${end}`.toLowerCase())) parts[parts.length - 1] = last.slice(0, -1)
  parts.push(isSplit ? next : ` ${next}`)
}

// Separated by commas, semicolons or tabs, whichever the first line has most of
function parseCsv(text: string): string[][] {
  const first = text.slice(0, text.search(/\n|$/)).replace(/"[^"]*"/g, '')
  const count = (separator: string) => first.split(separator).length
  const separator = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0]
  const rows: string[][] = [[]]
  // A quoted value (with "" for a quote in it) or a plain one, and what comes after it
  const cell = new RegExp(`(?:"((?:[^"]|"")*)"|([^${separator}\\r\\n]*))[^${separator}\\r\\n]*(${separator}|\\r\\n?|\\n|$)`, 'gy')
  for (let match = cell.exec(text); match; match = cell.exec(text)) {
    rows[rows.length - 1].push(match[1]?.replace(/""/g, '"') ?? match[2])
    if (!match[3] || cell.lastIndex >= text.length) break
    if (match[3] !== separator) rows.push([])
  }
  return rows.filter((row) => row.some((value) => value.trim()))
}

// --- Word, PowerPoint and web pages -----------------------------------------------

async function wordToMarkdown(filePath: string): Promise<string> {
  const options = {
    styleMap: ["p[style-name='Title'] => h1:fresh"],
    // Pictures aren't text, so their data is left out
    convertImage: mammoth.images.imgElement(async () => ({ src: '' })),
  }
  const { value } = await mammoth.convertToHtml({ path: filePath }, options)
  // Footnotes end with an arrow back to their place in the text
  return htmlToMarkdown(value.replace(/<a href="#(?:foot|end)note-ref-[^"]*">↑<\/a>/g, ''))
}

function slidesToMarkdown(slides: { number: number; xml: string; notes: string[] }[]): { text: string; title: string } {
  const read = slides.map(({ number, xml, notes }) => {
    const shapes = xml.match(/<p:sp\b[\s\S]*?<\/p:sp>|<a:tbl\b[\s\S]*?<\/a:tbl>/g) ?? []
    const titleShape = shapes.find((shape) => /<p:ph\b[^>]*\btype="(?:title|ctrTitle)"/.test(shape) && paragraphs(shape).length)
    const title = titleShape ? paragraphs(titleShape).join(' ') : ''
    const body = shapes.filter((shape) => shape !== titleShape && !/<p:ph\b[^>]*\btype="(?:sldNum|dt|ftr)"/.test(shape)).map((shape) => (shape.startsWith('<a:tbl') ? slideTable(shape) : slideText(shape)))
    const spoken = notes.length ? `Notes: ${escape(notes.join(' '))}` : ''
    return { title, text: [`## ${escape(title) || `Slide ${number}`}`, ...body, spoken].filter(Boolean).join('\n\n') }
  })
  return { title: read[0]?.title ?? '', text: read.map((slide) => slide.text).join('\n\n') }
}

function slideTable(xml: string): string {
  const rows = (xml.match(/<a:tr\b[\s\S]*?<\/a:tr>/g) ?? []).map((row) => (row.match(/<a:tc\b[^>]*\/>|<a:tc\b[\s\S]*?<\/a:tc>/g) ?? []).map((cell) => paragraphs(cell).join(' ')))
  return rows.some((row) => row.some(Boolean)) ? table(rows) : ''
}

// The main text box of a slide has bullets unless they are turned off; any other box only when they are turned on
function slideText(shape: string): string {
  const isBody = /<p:ph\b(?![^>]*\btype="(?!body|obj)[^"]*")/.test(shape)
  const lines = (shape.match(/<a:p>[\s\S]*?<\/a:p>|<a:p\s[\s\S]*?<\/a:p>/g) ?? []).flatMap((p) => {
    const text = paragraphs(p).join(' ')
    if (!text) return []
    const isItem = /<a:bu(?:Char|AutoNum|Blip)\b/.test(p) || (isBody && !/<a:buNone\b/.test(p))
    const level = Number(attr(/<a:pPr\b[^>]*>/.exec(p)?.[0] ?? '', 'lvl')) || 0
    return [{ isItem, text: isItem ? `${'  '.repeat(level)}- ${escape(text)}` : escape(text) }]
  })
  // A single line is a sentence, not a list
  if (lines.length === 1) return lines[0].text.replace(/^\s*- /, '')
  return lines.map(({ isItem, text }, i) => (i ? (isItem && lines[i - 1].isItem ? '\n' : '\n\n') : '') + text).join('')
}

function readHtml(html: string): { text: string; title: string } {
  const text = htmlToMarkdown(html)
  const title = decodeEntities(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '')
  return { text, title: firstHeading(text) || title }
}

const decodeEntities = (html: string) => convert(html, { wordwrap: false }).replace(/\s+/g, ' ').trim()

type HtmlNode = { type: string; name?: string; data?: string; attribs?: Record<string, string>; children?: HtmlNode[] }

const SKIPPED = ['nav', 'footer', 'aside', 'form', 'script', 'style', 'noscript', 'svg', 'img', 'head', 'template', 'button', 'iframe']
const BLOCKS = [
  ...['address', 'article', 'blockquote', 'body', 'caption', 'center', 'dd', 'details', 'div', 'dl', 'dt', 'fieldset', 'figcaption', 'figure', 'header', 'hgroup', 'html', 'li', 'main', 'p'],
  ...['section', 'summary', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr'],
]

// The same part of the page as the other modes read: the first of <article>, <main> or <body> with real text
function htmlToMarkdown(html: string): string {
  const page = /<body\b/i.test(html) ? html : `<body>${html}</body>`
  const junk = new Set(junkClasses(html))
  for (const base of ['article', 'main', 'body']) {
    const found: string[] = []
    convert(page, {
      baseElements: { selectors: [base], returnDomByDefault: false },
      selectors: [{ selector: base, format: 'markdown' }],
      formatters: { markdown: (element: unknown) => void found.push(blocksOf([withoutJunk(element as HtmlNode, junk)]).join('\n\n')) },
    })
    const text = found.join('\n\n')
    if (text.length > 200 || base === 'body') return text
  }
  return ''
}

function withoutJunk(node: HtmlNode, junk: Set<string>): HtmlNode {
  if (!node.children) return node
  const isJunk = ({ attribs }: HtmlNode) => attribs?.role === 'navigation' || (attribs?.class ?? '').split(/\s+/).some((name) => junk.has(name))
  return { ...node, children: node.children.filter((child) => !isJunk(child)).map((child) => withoutJunk(child, junk)) }
}

function blocksOf(nodes: HtmlNode[]): string[] {
  const blocks: string[] = []
  let inline = ''
  const flush = () => {
    const lines = inline.split('\n').map((line) => line.replace(/[\s\u00a0]+/g, ' ').trim())
    const text = lines.join('\n').trim()
    if (text) blocks.push(escape(text).replace(/\n{2,}/g, '\n\n').replace(/(?<!\n)\n(?!\n)/g, '  \n'))
    inline = ''
  }
  const add = (block: string) => {
    flush()
    if (block.trim()) blocks.push(block)
  }
  const visit = (node: HtmlNode) => {
    const { name = '', children = [] } = node
    if (node.type === 'text') inline += (node.data ?? '').replace(/\s+/g, ' ')
    else if (!node.name || SKIPPED.includes(name) || /\bmw-editsection\b/.test(node.attribs?.class ?? '')) return
    else if (name === 'br') inline += '\n'
    else if (/^h[1-6]$/.test(name)) add(heading(Number(name[1]), children))
    else if (name === 'ul' || name === 'ol') add(listOf(node))
    else if (name === 'table') add(tableOf(node) ?? blocksOf(children).join('\n\n'))
    else if (name === 'pre') add(`\`\`\`\n${rawText(node).replace(/^\n|\s+$/g, '')}\n\`\`\``)
    else if (BLOCKS.includes(name)) {
      flush()
      children.forEach(visit)
      flush()
    } else children.forEach(visit)
  }
  nodes.forEach(visit)
  flush()
  return blocks
}

const oneLine = (nodes: HtmlNode[]) => blocksOf(nodes).join(' ').replace(/\s*\n\s*/g, ' ')

function heading(level: number, children: HtmlNode[]): string {
  const text = oneLine(children)
  return text && `${'#'.repeat(level)} ${text}`
}

const rawText = (node: HtmlNode): string => (node.name === 'br' ? '\n' : (node.data ?? '') + (node.children ?? []).map(rawText).join(''))

const isListBlock = (block: string) => /^(?:- |\d+\. )/.test(block)

function listOf(list: HtmlNode): string {
  let number = Number(list.attribs?.start ?? 1) || 1
  const items = (list.children ?? []).flatMap((child) => {
    // Some pages put a nested list next to the items instead of inside one
    const blocks = blocksOf(child.name === 'li' ? (child.children ?? []) : [child])
    if (!blocks.length) return []
    if (child.name === 'ul' || child.name === 'ol') return [indent(blocks.join('\n'), 2)]
    const mark = list.name === 'ol' ? `${number++}. ` : '- '
    const text = blocks.map((block, i) => (i ? (isListBlock(block) ? '\n' : '\n\n') : '') + block).join('')
    return [mark + indent(text, mark.length).trimStart()]
  })
  return items.join('\n')
}

const indent = (text: string, spaces: number) => text.replace(/^(?=.)/gm, ' '.repeat(spaces))

// Null for a table that only places things on the page
function tableOf(element: HtmlNode): string | null {
  // Looked at first: converting the cells of every level twice would take twice as long for each one
  if (descendants(element, 'table').length) return null
  const rowNodes = descendants(element, 'tr')
  const rows: string[][] = rowNodes.map(() => [])
  rowNodes.forEach((row, r) => {
    let column = 0
    for (const cell of (row.children ?? []).filter((c) => c.name === 'td' || c.name === 'th')) {
      // Places taken by a cell from a row above
      while (rows[r][column] !== undefined) column++
      const text = oneLine(cell.children ?? [])
      const span = (name: string) => Math.min(Math.max(Number(cell.attribs?.[name]) || 1, 1), 100)
      for (let down = 0; down < span('rowspan') && r + down < rows.length; down++) {
        for (let right = 0; right < span('colspan'); right++) rows[r + down][column + right] = down || right ? '' : text
      }
      column += span('colspan')
    }
  })
  const filled = rows.map((row) => Array.from(row, (cell) => cell ?? '')).filter((row) => row.some(Boolean))
  const isLayout = filled.some((row) => row.some((cell) => cell.length > 1000))
  if (isLayout || filled.length < 2 || !filled.some((row) => row.filter(Boolean).length > 1)) return null
  const caption = descendants(element, 'caption').map((c) => oneLine(c.children ?? []))[0]
  // The cells are escaped already
  return [caption, markdownTable(filled)].filter(Boolean).join('\n\n')
}

// Not the ones inside another table
function descendants(node: HtmlNode, name: string): HtmlNode[] {
  return (node.children ?? []).flatMap((child) => (child.name === name ? [child] : child.name === 'table' ? [] : descendants(child, name)))
}
