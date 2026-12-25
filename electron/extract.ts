import fs from 'fs'
import path from 'path'
import { convert } from 'html-to-text'
import JSZip from 'jszip'
import mammoth from 'mammoth'
import { PDFParse } from 'pdf-parse'
import { PDFDocument } from 'pdf-lib'
import { askForText, describeEnd, readPieces, RefusalError, type ClaudeClient } from './claude'
import { IMAGE_EXTENSIONS, isSupported, MAX_FOLDER_FILES } from './fileTypes'
import type { Hooks } from './jobs'
import { addParagraphs, withoutWebMenus, type PdfPage, type TextItem } from './pdfText'
import type { SourceRef } from './types'

// gap says how much of the document couldn't be read
export type Extracted = { text: string; method: string; gap?: string }
// keepsPartial: the pages read before Stop or an account error are a result by themselves. Everything else needs Claude again afterwards.
export type ExtractContext = Hooks & { client: ClaudeClient; model: string; readVisuals: boolean; keepsPartial?: boolean }

// Pages sent to Claude per request
const PAGES_PER_READ = 10
// Below this many characters per page, a PDF is mostly scanned images with little or no text layer
const MIN_CHARS_PER_PAGE = 100
// Claude takes at most 5 MB of base64 per image, which is 3.75 MB of file
const MAX_IMAGE_BASE64 = 5 * 1024 * 1024
const MAX_SHEET_ROWS = 5000
// PowerPoint, Word and Excel files, EPUBs and web pages keep more of their structure in cleanText.ts, which shares the readers below

export async function extractSource(source: SourceRef, ctx: ExtractContext): Promise<Extracted> {
  if (source.kind === 'url') return extractUrl(source.url, ctx)

  const ext = path.extname(source.path).toLowerCase()
  if (IMAGE_EXTENSIONS.includes(ext)) return extractImage(await fs.promises.readFile(source.path), ctx)
  if (ext === '.pdf') return extractPdf(await fs.promises.readFile(source.path), ctx)
  return readTextDocument(source.path, ext)
}

// What a file holds, found out on this computer for free: its text, and the pages Claude would have to read.
// needsClaude means that text is missing (images, scanned PDFs), so those pages are always read.
export type LocalFacts = { text: string; pages: number; needsClaude: boolean }

export async function inspectFile(filePath: string): Promise<LocalFacts> {
  const ext = path.extname(filePath).toLowerCase()
  if (IMAGE_EXTENSIONS.includes(ext)) {
    checkImage(await fs.promises.readFile(filePath))
    return { text: '', pages: 1, needsClaude: true }
  }
  if (ext !== '.pdf') return { text: (await readTextDocument(filePath, ext)).text, pages: 0, needsClaude: false }

  const buffer = await fs.promises.readFile(filePath)
  const parsed = await readPdfText(buffer).catch(() => null)
  if (parsed && !isScanned(parsed)) return { text: parsed.text, pages: parsed.pages, needsClaude: false }
  return { text: '', pages: (await openPdf(buffer)).pageCount, needsClaude: true }
}

// Every type that can be read completely without Claude
async function readTextDocument(filePath: string, ext: string): Promise<Extracted> {
  switch (ext) {
    case '.docx':
      return { text: (await mammoth.extractRawText({ path: filePath })).value, method: 'Word document' }
    case '.pptx':
      return { text: await extractPptx(filePath), method: 'PowerPoint slides and notes' }
    case '.xlsx':
      return extractXlsx(filePath)
    case '.epub':
      return { text: await extractEpub(filePath), method: 'EPUB book' }
    case '.html':
    case '.htm':
      return { text: htmlToText(decodeHtml(await fs.promises.readFile(filePath))), method: 'HTML file' }
    case '.txt':
    case '.md':
    case '.csv':
      return { text: await readText(filePath), method: 'text file' }
    default:
      throw new Error(`Unsupported file type: ${ext || 'no extension'}`)
  }
}

// Every readable file in a folder and its subfolders (hidden ones skipped), up to MAX_FOLDER_FILES.
// truncated says there were more, so the window can tell the user instead of leaving files out silently.
export async function listSupportedFiles(dir: string): Promise<{ files: string[]; truncated: boolean }> {
  const found: string[] = []
  const walk = async (current: string) => {
    for (const entry of await fs.promises.readdir(current, { withFileTypes: true })) {
      if (found.length > MAX_FOLDER_FILES) return
      if (entry.name.startsWith('.')) continue
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) await walk(full)
      else if (entry.isFile() && isSupported(entry.name)) found.push(full)
    }
  }
  await walk(dir)
  found.sort((a, b) => a.localeCompare(b))
  return { files: found.slice(0, MAX_FOLDER_FILES), truncated: found.length > MAX_FOLDER_FILES }
}

export async function readText(filePath: string): Promise<string> {
  return decodeText(await fs.promises.readFile(filePath))
}

// UTF-8 or UTF-16 when the file says so or fits, otherwise the encoding it declares, otherwise Turkish Windows text
export function decodeText(bytes: Buffer, declared = ''): string {
  const mark = bytes.toString('hex', 0, 3)
  if (mark.startsWith('fffe')) return new TextDecoder('utf-16le').decode(bytes)
  if (mark.startsWith('feff')) return new TextDecoder('utf-16be').decode(bytes)

  const text = new TextDecoder().decode(bytes)
  const broken = text.match(/\ufffd/g)?.length ?? 0
  // A damaged character or two in a UTF-8 file doesn't make it another encoding
  if (!broken || mark === 'efbbbf' || broken < (text.match(/[^\x00-\x7f]/g)?.length ?? 0) / 10) return text
  try {
    return new TextDecoder(/^(utf-?8)?$/i.test(declared) ? 'windows-1254' : declared).decode(bytes)
  } catch {
    // An encoding name that doesn't exist
    return new TextDecoder('windows-1254').decode(bytes)
  }
}

export function decodeHtml(bytes: Buffer, declared?: string): string {
  return decodeText(bytes, declared ?? /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(bytes.toString('latin1', 0, 4096))?.[1])
}

// --- PDFs and images -------------------------------------------------------------

// format says how the pages become one text, when Claude isn't needed to read them
export async function extractPdf(buffer: Buffer, ctx: ExtractContext, format = joinPages): Promise<Extracted> {
  const parsed = await readPdfText(buffer).catch(() => null)
  if (!parsed) {
    return { ...(await readPdfWithClaude(buffer, ctx)), method: "PDF read by Claude (its text couldn't be extracted locally)" }
  }
  const scanned = isScanned(parsed)
  if (!scanned && !ctx.readVisuals) return { text: format === joinPages ? parsed.text : format(parsed.contents), method: 'PDF text' }

  return { ...(await readPdfWithClaude(buffer, ctx)), method: scanned ? 'scanned PDF, read by Claude' : 'PDF read by Claude, including images and tables' }
}

function isScanned({ text, pages }: { text: string; pages: number }): boolean {
  return text.trim().length < MIN_CHARS_PER_PAGE * Math.max(pages, 1)
}

// The PDF's own text layer, read locally for free
async function readPdfText(buffer: Buffer): Promise<{ text: string; pages: number; contents: PdfPage[] }> {
  // A copy, because the PDF engine may take over (and empty) the memory it is given
  const parser = new PDFParse({ data: new Uint8Array(buffer) })
  try {
    const result = await parser.getText({ pageJoiner: '\n\n' })
    const contents: PdfPage[] = []
    for (const { num, text } of result.pages) contents.push({ text, items: await textItems(parser, num) })
    return { text: joinPages(contents), pages: result.total, contents }
  } finally {
    await parser.destroy()
  }
}

const joinPages = (pages: PdfPage[]) => withoutWebMenus(pages.map(({ text, items }) => addParagraphs(text, items)).join('\n\n').split('\0').join(''))

type PdfDocument = { getPage(page: number): Promise<{ getTextContent(): Promise<{ items: (TextItem | object)[] }> }> }

// Where the text sits on a page. The parser keeps its document to itself, so without it the text just stays as it was read.
async function textItems(parser: PDFParse, page: number): Promise<TextItem[]> {
  try {
    const { doc } = parser as unknown as { doc: PdfDocument }
    const { items } = await (await doc.getPage(page)).getTextContent()
    return items.filter((item): item is TextItem => 'str' in item)
  } catch {
    return []
  }
}

type PageRange = { first: number; count: number }

// Sends the PDF in parts of PAGES_PER_READ pages, so each request only pays for the pages it reads.
// Pages that can't be read leave a line saying so in the text.
async function readPdfWithClaude(buffer: Buffer, ctx: ExtractContext): Promise<{ text: string; gap?: string }> {
  const { pdf, pageCount } = await openPdf(buffer)
  const ranges = pageRanges(1, pageCount, PAGES_PER_READ)
  let read = 0
  ctx.onProgress(`Reading pages with Claude… 0 of ${pageCount}`, 0, pageCount)

  const { outcomes, ended } = await readPieces(
    ctx.client,
    ranges,
    (range) => readPages(pdf, range, ctx),
    ({ first, count }, error) => (error instanceof RefusalError ? [] : pageRanges(first, count, Math.ceil(count / 2))),
    ({ count }) => {
      read += count
      ctx.onProgress(`Reading pages with Claude… ${read} of ${pageCount}`, read, pageCount)
    }
  )

  const failed = outcomes.filter((o) => 'error' in o)
  if (ended && (!ctx.keepsPartial || failed.length === outcomes.length)) throw ended
  if (failed.length === outcomes.length) throw failed[0].error
  const count = (pieces: typeof failed) => pieces.reduce((total, { piece }) => total + piece.count, 0)
  const notReached = count(failed.filter(({ error }) => error === ended))
  const missing = count(failed) - notReached
  const gaps = [
    notReached && describeEnd(ended, notReached, pageCount, 'pages'),
    missing && `${missing} of ${pageCount} pages couldn't be read.`,
  ].filter(Boolean)
  return {
    text: outcomes.map((o) => ('error' in o ? `[${pagesLabel(o.piece)} ${o.error === ended ? (o.piece.count === 1 ? 'was not read' : 'were not read') : 'could not be read'}]` : o.result)).join('\n\n'),
    ...(gaps.length && { gap: gaps.join(' ') }),
  }
}

function pageRanges(first: number, count: number, size: number): PageRange[] {
  return Array.from({ length: Math.ceil(count / size) }, (_, i) => ({ first: first + i * size, count: Math.min(size, count - i * size) }))
}

const pagesLabel = ({ first, count }: PageRange) => (count === 1 ? `Page ${first}` : `Pages ${first} to ${first + count - 1}`)

async function readPages(pdf: PDFDocument, { first, count }: PageRange, ctx: ExtractContext): Promise<string> {
  const part = await PDFDocument.create()
  const pages = await part.copyPages(pdf, Array.from({ length: count }, (_, i) => first - 1 + i))
  for (const page of pages) part.addPage(page)
  const data = Buffer.from(await part.save()).toString('base64')
  return askForText(ctx.client, ctx.model, [
    { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } },
    { type: 'text', text: transcribePrompt('these PDF pages', first) },
  ])
}

// pdf-lib accepts some broken files and only fails once their pages are read, so both steps share one check
async function openPdf(buffer: Buffer): Promise<{ pdf: PDFDocument; pageCount: number }> {
  const opened = await PDFDocument.load(buffer, { ignoreEncryption: true })
    .then((pdf) => ({ pdf, pageCount: pdf.getPageCount() }))
    .catch(() => null)
  if (!opened?.pageCount) throw new Error("This PDF couldn't be opened. It may be damaged.")
  // pdf-lib can't decrypt, so pages copied out of an encrypted PDF would be unreadable
  if (opened.pdf.isEncrypted) {
    throw new Error('This PDF is encrypted, so its pages can\'t be sent to Claude. Save an unprotected copy (for example with "Print to PDF") and try again.')
  }
  return opened
}

export async function extractImage(buffer: Buffer, ctx: ExtractContext): Promise<Extracted> {
  const mediaType = checkImage(buffer)
  ctx.onProgress('Reading the image with Claude…', 0, 1)
  const text = await askForText(ctx.client, ctx.model, [
    { type: 'image', source: { type: 'base64', media_type: mediaType, data: buffer.toString('base64') } },
    { type: 'text', text: transcribePrompt('this image') },
  ])
  ctx.onProgress('Reading the image with Claude…', 1, 1)
  return { text, method: 'image, read by Claude' }
}

// The image's type, after checking that Claude can take it
function checkImage(buffer: Buffer): ImageType {
  const mediaType = imageType(buffer)
  if (!mediaType) throw new Error("This isn't a PNG, JPEG, WebP or GIF image. Open it in an image editor, save it as JPEG or PNG, and try again.")
  if (Math.ceil(buffer.length / 3) * 4 > MAX_IMAGE_BASE64) {
    throw new Error('Images must be smaller than 3.75 MB. Save it as a JPEG or scale it down, then try again.')
  }
  return mediaType
}

type ImageType = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp'

// The real format, from the file's first bytes: a photo named .png is often a JPEG, and Claude rejects a mismatched type
export function imageType(buffer: Buffer): ImageType | null {
  const startsWith = (...bytes: number[]) => bytes.every((b, i) => buffer[i] === b)
  const text = (from: number, to: number) => buffer.toString('latin1', from, to)
  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png'
  if (startsWith(0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (text(0, 6) === 'GIF87a' || text(0, 6) === 'GIF89a') return 'image/gif'
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'image/webp'
  return null
}

function transcribePrompt(what: string, firstPage?: number): string {
  const pages = firstPage ? `\n- Start each page with a line like "--- Page ${firstPage} ---", numbering the pages from ${firstPage}.` : ''
  return `Transcribe ${what} into clean Markdown.
- Keep all of the text, in reading order. Do not summarize, shorten or translate it.
- Write tables as Markdown tables.
- For every chart, diagram, figure or photo, add a short description in square brackets, like [Figure: ...], including any numbers, labels or trends it shows.${pages}
- Output only the transcription, with no introduction or closing remarks.`
}

// --- Web pages and HTML ----------------------------------------------------------

async function extractUrl(url: string, ctx: ExtractContext): Promise<Extracted> {
  const { bytes, type, charset } = await download(url, ctx)
  if (type === 'application/pdf') return extractPdf(bytes, ctx)
  if (type.startsWith('image/')) return extractImage(bytes, ctx)
  return { text: type.includes('html') ? htmlToText(decodeHtml(bytes, charset)) : decodeText(bytes, charset), method: 'web page' }
}

// type is 'application/pdf', an image type, or one that contains 'html' or is 'text/plain'
const MAX_DOWNLOAD_BYTES = 100 * 1024 * 1024

export async function download(url: string, ctx: ExtractContext): Promise<{ bytes: Buffer; type: string; charset?: string }> {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error(`"${url}" isn't a valid web address.`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('Only http:// and https:// links are supported.')

  ctx.onProgress('Downloading the page…', 0, 1)
  const response = await fetch(parsed, {
    signal: AbortSignal.timeout(30_000),
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; Cipher document reader)' },
  }).catch(() => {
    throw new Error(`Couldn't download ${url}. Check the link and your internet connection.`)
  })
  if (!response.ok) throw new Error(`${url} returned an error (HTTP ${response.status}).`)

  const header = response.headers.get('content-type') ?? ''
  const type = /application\/pdf|^image\/[\w.+-]+|text\/plain|[\w/+-]*html/.exec(header)?.[0]
  if (!type) throw new Error(`${url} isn't a web page (${header.split(';')[0] || 'unknown type'}).`)
  return { bytes: await readBody(response, url), type, charset: /charset\s*=\s*["']?([\w-]+)/i.exec(header)?.[1] }
}

async function readBody(response: Response, url: string): Promise<Buffer> {
  const pieces: Uint8Array[] = []
  let size = 0
  try {
    for await (const piece of (response.body ?? []) as AsyncIterable<Uint8Array>) {
      size += piece.length
      if (size > MAX_DOWNLOAD_BYTES) break
      pieces.push(piece)
    }
  } catch {
    throw new Error(`The download of ${url} broke off or took too long. Try again.`)
  }
  if (size > MAX_DOWNLOAD_BYTES) throw new Error(`${url} is larger than ${MAX_DOWNLOAD_BYTES / 1024 / 1024} MB, which is too big to download here.`)
  return Buffer.concat(pieces)
}

// What Wikipedia and other wikis put around an article: languages, contents, boxes with related articles, categories.
// The names are only this clear on a wiki; elsewhere they could stand for the text itself.
const WIKI_JUNK = ['mw-portlet', 'vector-dropdown', 'vector-toc', 'toc', 'navbox', 'navbox-styles', 'catlinks', 'mw-editsection', 'mw-jump-link', 'sistersitebox', 'authority-control', 'printfooter', 'noprint', 'ambox']
const isWiki = (html: string) => /<meta\b[^>]*\bcontent="MediaWiki\b/i.test(html)

// Class names of the elements to leave out of a page, on top of <nav>, <footer> and the like
export const junkClasses = (html: string): string[] => (isWiki(html) ? WIKI_JUNK : [])

// The page's main content: the first of <article>, <main> or <body> with real text, without menus, footers or images
function htmlToText(html: string): string {
  for (const base of ['article', 'main', 'body']) {
    const text = convert(html, {
      wordwrap: false,
      // Without this, a page that has no <article> would be taken whole, menus included
      baseElements: { selectors: [base], returnDomByDefault: base === 'body' },
      selectors: [
        ...['nav', 'footer', 'aside', 'form', 'script', 'style', 'noscript', 'svg', 'img', '[role=navigation]', ...junkClasses(html).map((name) => `.${name}`)].map((selector) => ({ selector, format: 'skip' })),
        { selector: 'a', options: { ignoreHref: true } },
        ...['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map((selector) => ({ selector, options: { uppercase: false } })),
      ],
    }).trim()
    if (text.length > 200 || base === 'body') return text
  }
  return ''
}

// --- Office files and EPUB (ZIP archives of XML) ----------------------------------

async function loadZip(filePath: string): Promise<JSZip> {
  return JSZip.loadAsync(await fs.promises.readFile(filePath)).catch(() => {
    throw new Error(`${path.basename(filePath)} couldn't be opened. It may be damaged or password-protected.`)
  })
}

async function extractPptx(filePath: string): Promise<string> {
  const slides = (await readSlides(filePath)).map(({ number, xml, notes }) =>
    [`## Slide ${number}`, ...paragraphs(xml), ...(notes.length ? ['', `Notes: ${notes.join(' ')}`] : [])].join('\n')
  )
  return slides.join('\n\n')
}

export async function readSlides(filePath: string): Promise<{ number: number; xml: string; notes: string[] }[]> {
  const zip = await loadZip(filePath)
  const slides: { number: number; xml: string; notes: string[] }[] = []
  for (const [i, slidePath] of (await slideOrder(zip)).entries()) {
    const xml = await zip.file(slidePath)?.async('string')
    if (!xml) continue
    const notesPath = [...(await readRels(zip, slidePath)).values()].find((r) => r.type.endsWith('/notesSlide'))?.target
    const notesXml = notesPath ? await zip.file(notesPath)?.async('string') : undefined
    // Notes pages also contain the slide number as a paragraph of its own
    slides.push({ number: i + 1, xml, notes: notesXml ? paragraphs(notesXml).filter((line) => !/^\d+$/.test(line)) : [] })
  }
  return slides
}

// Slides in presentation order; the file names (slide1.xml, …) keep their original numbers after slides are moved
async function slideOrder(zip: JSZip): Promise<string[]> {
  const presentation = (await zip.file('ppt/presentation.xml')?.async('string')) ?? ''
  const rels = await readRels(zip, 'ppt/presentation.xml')
  const ordered = [...presentation.matchAll(/<p:sldId\b[^>]*>/g)]
    .map((m) => rels.get(attr(m[0], 'r:id'))?.target)
    .filter((target): target is string => !!target)
  if (ordered.length) return ordered
  const number = (name: string) => Number(/(\d+)\.xml$/.exec(name)?.[1] ?? 0)
  return Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => number(a) - number(b))
}

// Text of every <a:p> paragraph, joining its <a:t> runs
export function paragraphs(xml: string): string[] {
  return xml
    .split(/<\/a:p>/)
    .map((p) => [...p.matchAll(/<a:t(?:\s[^>]*)?>([^<]*)<\/a:t>/g)].map((m) => decodeXml(m[1])).join('').trim())
    .filter(Boolean)
}

async function extractXlsx(filePath: string): Promise<Extracted> {
  const { sheets, truncated } = await readSheets(filePath, MAX_SHEET_ROWS)
  const limit = MAX_SHEET_ROWS.toLocaleString('en-US')
  return {
    text: sheets.map(({ name, rows }) => `## Sheet: ${name}\n\n${markdownTable(rows)}`).join('\n\n'),
    method: truncated ? `Excel workbook (only the first ${limit} rows)` : 'Excel workbook',
  }
}

// Excel stores a date as a number of days. With `dates` they are written as dates instead.
export async function readSheets(filePath: string, maxRows: number, dates = false): Promise<{ sheets: { name: string; rows: string[][] }[]; truncated: boolean }> {
  const zip = await loadZip(filePath)
  const shared = sharedStrings((await zip.file('xl/sharedStrings.xml')?.async('string')) ?? '')
  const workbook = (await zip.file('xl/workbook.xml')?.async('string')) ?? ''
  const rels = await readRels(zip, 'xl/workbook.xml')
  const isDate = dates ? dateStyles((await zip.file('xl/styles.xml')?.async('string')) ?? '') : []
  const from1904 = /<workbookPr\b[^>]*\bdate1904="(?:1|true)"/.test(workbook)

  const sheets: { name: string; rows: string[][] }[] = []
  let rowsLeft = maxRows
  let truncated = false
  for (const [tag] of workbook.matchAll(/<sheet\b[^>]*>/g)) {
    const target = rels.get(attr(tag, 'r:id'))?.target
    const xml = target ? await zip.file(target)?.async('string') : undefined
    if (!xml) continue
    const rows = sheetRows(xml, shared, (style, raw) => (isDate[style] ? asDate(raw, from1904) : raw))
    if (rows.length > rowsLeft) truncated = true
    sheets.push({ name: decodeXml(attr(tag, 'name')), rows: rows.slice(0, rowsLeft) })
    rowsLeft -= Math.min(rows.length, rowsLeft)
    if (rowsLeft <= 0) break
  }
  return { sheets, truncated }
}

// For every cell style: does it show its number as a date?
function dateStyles(xml: string): boolean[] {
  const custom = new Map((xml.match(/<numFmt\b[^>]*>/g) ?? []).map((tag) => [attr(tag, 'numFmtId'), decodeXml(attr(tag, 'formatCode'))]))
  const formats = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] ?? ''
  return (formats.match(/<xf\b[^>]*>/g) ?? []).map((tag) => {
    const id = attr(tag, 'numFmtId')
    // Texts in quotes and parts like [Red] can hold these letters too. Without a day or year it is a time or a duration.
    const code = custom.get(id)?.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')
    return code === undefined ? ['14', '15', '16', '17', '22'].includes(id) : /[dy]/i.test(code)
  })
}

function asDate(raw: string, from1904: boolean): string {
  const days = Number(raw)
  if (!raw || !(days >= 1) || days > 2_958_465) return raw
  // Day 25,569 is 1 January 1970
  const date = new Date(Math.round((days + (from1904 ? 1462 : 0) - 25_569) * 86_400) * 1000).toISOString()
  return days % 1 ? date.slice(0, 16).replace('T', ' ') : date.slice(0, 10)
}

function sharedStrings(xml: string): string[] {
  return (xml.match(/<si\b[^>]*>[\s\S]*?<\/si>/g) ?? []).map((si) => [...si.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => decodeXml(m[1])).join(''))
}

function sheetRows(xml: string, shared: string[], show: (style: number, raw: string) => string): string[][] {
  const rows: string[][] = []
  // Empty self-closing rows come first in the pattern so they can't swallow the next row
  for (const [, inner] of xml.matchAll(/<row\b[^>]*\/>|<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    if (!inner) continue
    const cells: string[] = []
    for (const [, attrs, content = ''] of inner.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const column = columnIndex(/\br="([A-Z]+)\d+"/.exec(attrs)?.[1] ?? '')
      const type = /\bt="(\w+)"/.exec(attrs)?.[1]
      const raw = /<v>([^<]*)<\/v>/.exec(content)?.[1] ?? ''
      const value =
        type === 's' ? shared[Number(raw)] ?? ''
        : type === 'inlineStr' ? [...content.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => decodeXml(m[1])).join('')
        : type === 'b' ? (raw === '1' ? 'TRUE' : 'FALSE')
        : type && type !== 'n' ? decodeXml(raw)
        : show(Number(/\bs="(\d+)"/.exec(attrs)?.[1] ?? -1), decodeXml(raw))
      cells[column >= 0 ? column : cells.length] = value
    }
    if (cells.some((cell) => cell?.trim())) rows.push(Array.from(cells, (cell) => cell ?? ''))
  }
  return rows
}

// "A" -> 0, "Z" -> 25, "AA" -> 26
function columnIndex(letters: string): number {
  return [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1
}

export function markdownTable(rows: string[][]): string {
  if (!rows.length) return '(empty sheet)'
  const width = rows.reduce((most, row) => Math.max(most, row.length), 0)
  const cell = (value: string) => value.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ')
  const line = (row: string[]) => `| ${Array.from({ length: width }, (_, i) => cell(row[i] ?? '')).join(' | ')} |`
  return [line(rows[0]), `|${' --- |'.repeat(width)}`, ...rows.slice(1).map(line)].join('\n')
}

async function extractEpub(filePath: string): Promise<string> {
  return (await readChapters(filePath)).chapters.map(htmlToText).filter(Boolean).join('\n\n')
}

// The HTML of every chapter, in reading order
export async function readChapters(filePath: string): Promise<{ title: string; chapters: string[] }> {
  const zip = await loadZip(filePath)
  const container = (await zip.file('META-INF/container.xml')?.async('string')) ?? ''
  const opfPath = attr(/<rootfile\b[^>]*>/.exec(container)?.[0] ?? '', 'full-path')
  const opf = opfPath ? await zip.file(opfPath)?.async('string') : undefined
  if (!opf) throw new Error(`The chapter list inside ${path.basename(filePath)} couldn't be read.`)

  const baseDir = path.posix.dirname(opfPath)
  const manifest = new Map((opf.match(/<item\b[^>]*>/g) ?? []).map((tag) => [attr(tag, 'id'), attr(tag, 'href')]))
  const chapters: string[] = []
  for (const tag of opf.match(/<itemref\b[^>]*>/g) ?? []) {
    const href = manifest.get(attr(tag, 'idref'))
    const html = href ? await zip.file(path.posix.join(baseDir, decodeURIComponent(href)))?.async('string') : undefined
    if (html) chapters.push(html)
  }
  return { title: decodeXml(/<dc:title\b[^>]*>([^<]*)</.exec(opf)?.[1] ?? '').trim(), chapters }
}

// A part's relationships (from its _rels file): id -> absolute target path inside the ZIP, and relationship type
async function readRels(zip: JSZip, partPath: string): Promise<Map<string, { target: string; type: string }>> {
  const dir = path.posix.dirname(partPath)
  const xml = (await zip.file(`${dir}/_rels/${path.posix.basename(partPath)}.rels`)?.async('string')) ?? ''
  const rels = new Map<string, { target: string; type: string }>()
  for (const tag of xml.match(/<Relationship\b[^>]*>/g) ?? []) {
    // Targets are usually relative to the part's folder, but some files use absolute paths ("/xl/worksheets/…")
    const target = attr(tag, 'Target')
    rels.set(attr(tag, 'Id'), { target: target.startsWith('/') ? target.slice(1) : path.posix.normalize(path.posix.join(dir, target)), type: attr(tag, 'Type') })
  }
  return rels
}

export function attr(tag: string, name: string): string {
  return new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? ''
}

export function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, code: string) => {
    const lower = code.toLowerCase()
    if (lower.startsWith('#x')) return String.fromCodePoint(parseInt(lower.slice(2), 16))
    if (lower.startsWith('#')) return String.fromCodePoint(parseInt(lower.slice(1), 10))
    return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[lower] ?? ''
  })
}
