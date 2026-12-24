import { randomUUID } from 'crypto'
import { BrowserWindow, session } from 'electron'
import { optionLetter } from '../src/screens/results/quiz'
import type { Span } from './markdownParts'
import { columnShares, isRtl, isWide, type Paper, type PaperPart } from './paper'
import type { DocumentMode } from './types'

// Prints a result to PDF in a hidden window. The page never touches the disk, and it can't run scripts or load anything:
// the text in it comes from documents.

const SCHEME = 'cipher-print'
const pages = new Map<string, string>()
let printer: Electron.Session | null = null

export async function pdfFile(paper: Paper): Promise<Buffer> {
  const url = `${SCHEME}://${randomUUID()}/`
  pages.set(url, pageHtml(paper))
  const window = new BrowserWindow({
    show: false,
    webPreferences: { session: printSession(), javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  })
  const crashed = new Promise<never>((_, reject) => {
    window.webContents.once('render-process-gone', () => reject(new Error("The PDF couldn't be made. The document may be too long for it; try Word instead.")))
  })
  const print = async () => {
    await window.loadURL(url)
    return window.webContents.printToPDF({
      pageSize: 'A4',
      landscape: isWide(paper),
      margins: { top: 0.75, bottom: 0.85, left: 0.8, right: 0.8 },
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: footer(paper.title),
      generateTaggedPDF: true,
      generateDocumentOutline: true,
    })
  }
  try {
    return await Promise.race([print(), crashed])
  } finally {
    pages.delete(url)
    window.destroy()
  }
}

// A session of its own, kept in memory, whose only page is the one being printed
function printSession(): Electron.Session {
  if (!printer) {
    printer = session.fromPartition(SCHEME)
    printer.protocol.handle(SCHEME, (request) => new Response(pages.get(request.url) ?? '', { headers: { 'content-type': 'text/html; charset=utf-8' } }))
  }
  return printer
}

const footer = (title: string) => `<div style="width: 100%; margin: 0 0.8in; display: flex; justify-content: space-between; gap: 10mm; font: 8pt 'Segoe UI', system-ui, sans-serif; color: #6b6777">
  <span style="overflow: hidden; white-space: nowrap; text-overflow: ellipsis"${dir(title)}>${escape(title)}</span>
  <span style="flex: none"><span class="pageNumber"></span> / <span class="totalPages"></span></span>
</div>`

// --- The page ----------------------------------------------------------------------

export const pageHtml = (paper: Paper) => `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escape(paper.title)}</title>
<style>${CSS}</style>
</head>
<body style="--ink: ${INKS[paper.mode]}">
${paper.showTitle ? `<header><h1${dir(paper.title)}><span>${escape(paper.title)}</span></h1>${paper.subtitle ? `<p class="subtitle"${dir(paper.subtitle)}>${escape(paper.subtitle)}</p>` : ''}${paper.kind ? `<p class="kind">${escape(paper.kind)}</p>` : ''}</header>` : ''}
${paper.parts.map(partHtml).join('\n')}
</body>
</html>`

function partHtml(part: PaperPart): string {
  switch (part.type) {
    case 'heading': {
      const tag = `h${Math.min(part.level + 1, 6)}`
      return `<${tag}${part.newPage ? ' class="new-page"' : ''}${dirOf(part.spans)}>${spansHtml(part.spans)}</${tag}>`
    }
    case 'paragraph':
      return `<p${part.lead ? ' class="lead"' : ''}${dirOf(part.spans)}>${spansHtml(part.spans)}</p>`
    case 'quote':
      return `<blockquote${dirOf(part.spans)}>${spansHtml(part.spans)}</blockquote>`
    case 'code':
      return `<pre>${escape(part.text)}</pre>`
    case 'rule':
      return '<hr>'
    case 'list':
      return listHtml(part.items)
    case 'table':
      return tableHtml(part.head, part.rows)
    case 'questions':
      return `<p class="name"><span>Name</span><span>Score</span></p>${part.items
        .map(
          (q, i) => `<section class="question"${dir(q.question)}><p><b>${i + 1}.</b> ${escape(q.question)}</p><ul>${q.options.map((option, n) => `<li><span class="ring">${optionLetter(n)}</span><span>${escape(option)}</span></li>`).join('')}</ul></section>`
        )
        .join('\n')}`
    case 'cards':
      return `<p class="hint">Cut along the lines and fold in the middle, or cover one side and test yourself.</p><div class="cards">${part.items
        .map(
          (c) => `<div class="card"><div${dir(c.front)}>${c.topic ? `<small>${escape(c.topic)}</small>` : ''}<p class="front">${escape(c.front)}</p></div><div${dir(c.back)}><p>${escape(c.back)}</p>${c.quote ? `<small class="proof">${escape(c.quote)}</small>` : ''}</div></div>`
        )
        .join('\n')}</div>`
  }
}

type Items = Extract<PaperPart, { type: 'list' }>['items']

// Items next to each other with the same kind of mark and direction share a list; deeper ones are indented
function listHtml(items: Items): string {
  let html = ''
  let open = ''
  let close = ''
  for (const { spans, depth, number, quote } of items) {
    const tag = number === undefined ? 'ul' : 'ol'
    const start = `<${tag}${dirOf(spans)}>`
    if (start !== open) html += close + start
    open = start
    close = `</${tag}>`
    html += `<li${number === undefined ? '' : ` value="${number}"`}${depth ? ` style="margin-inline-start: ${depth * 6}mm"` : ''}>${spansHtml(spans)}${quote ? `<blockquote${dir(quote)}>${escape(quote)}</blockquote>` : ''}</li>`
  }
  return html + close
}

function tableHtml(head: Span[][], rows: Span[][][]): string {
  const cells = (row: Span[][], tag: 'th' | 'td') => `<tr>${row.map((cell) => `<${tag}${dirOf(cell)}>${spansHtml(cell)}</${tag}>`).join('')}</tr>`
  const size = head.length > 5 ? ' class="small"' : ''
  return `<table${size}><colgroup>${columnShares([head, ...rows]).map((share) => `<col style="width: ${(share * 100).toFixed(2)}%">`).join('')}</colgroup><thead>${cells(head, 'th')}</thead><tbody>${rows.map((row) => cells(row, 'td')).join('')}</tbody></table>`
}

const spansHtml = (spans: Span[]) =>
  spans
    .map((span) => {
      let html = escape(span.text)
      if (span.code) html = `<code>${html}</code>`
      if (span.italic) html = `<i>${html}</i>`
      if (span.bold) html = `<b>${html}</b>`
      return span.href ? `<a href="${escape(span.href)}">${html}</a>` : html
    })
    .join('')

const dir = (text: string) => (isRtl(text) ? ' dir="rtl"' : '')
const dirOf = (spans: Span[]) => dir(spans.map((s) => s.text).join(''))
const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// The highlighters of the app (--ink-* in tokens.css), as they look on white paper
const INKS: Record<DocumentMode, string> = {
  'student-summary': '#a9dcff',
  flashcards: '#ffc0b2',
  quiz: '#a5efd0',
  'academic-research': '#d3c6ff',
  'knowledge-base': '#ffc6e4',
  analytics: '#e2f09f',
  'plain-text': '#e4def5',
}

const CSS = `
* { box-sizing: border-box; }
body { margin: 0; color: #1c1926; font: 10.5pt/1.55 Cambria, Charter, Georgia, serif; overflow-wrap: anywhere; orphans: 3; widows: 3; }
/* Line breaks inside a text are real ones */
h1, h2, h3, h4, h5, h6, p, li, th, td, blockquote, small { white-space: pre-line; }
h1, h2, h3, h4, h5, h6, th, .kind, .hint, .name, .ring, small { font-family: 'Segoe UI', system-ui, sans-serif; }
h1, h2, h3, h4, h5, h6 { break-after: avoid; break-inside: avoid; line-height: 1.25; margin: 6mm 0 2mm; font-weight: 600; }
h1 { font-size: 22pt; margin: 0; letter-spacing: -0.01em; }
h1 span { background: linear-gradient(var(--ink), var(--ink)) 0 92% / 100% 0.32em no-repeat; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
h2 { font-size: 14pt; margin-top: 8mm; }
h3 { font-size: 11.5pt; }
h4, h5, h6 { font-size: 10.5pt; }
header { margin-bottom: 7mm; }
p { margin: 0 0 2.6mm; }
.subtitle { margin: 2.5mm 0 0; font-size: 13pt; color: #4b4659; }
.kind { margin: 2.5mm 0 0; font-size: 9pt; color: #6b6777; }
.lead { font-size: 13pt; line-height: 1.45; margin-bottom: 4mm; }
.new-page { break-before: page; margin-top: 0; }
a { color: #0b5cad; }
ul, ol { text-align: start; margin: 0 0 3mm; padding-inline-start: 6mm; }
li { margin-bottom: 1.4mm; padding-inline-start: 1mm; }
li::marker { color: #6b6777; }
blockquote { text-align: start; margin: 1.5mm 0 3mm; padding-inline-start: 4mm; border-inline-start: 0.6mm solid #d5d1e0; color: #55505f; font-style: italic; }
li:has(blockquote) { break-inside: avoid; }
li blockquote { margin-bottom: 2.5mm; font-size: 9.5pt; }
hr { border: 0; border-top: 0.3mm solid #d5d1e0; margin: 5mm 0; }
pre, code { font-family: Consolas, Menlo, monospace; font-size: 0.88em; }
pre { white-space: pre-wrap; background: #f5f4f8; padding: 3mm 4mm; border-radius: 1.5mm; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
table { width: 100%; table-layout: fixed; border-collapse: collapse; margin: 1mm 0 5mm; font-size: 9.5pt; line-height: 1.4; }
table.small { font-size: 8pt; }
th, td { text-align: start; vertical-align: top; padding: 1.6mm 2mm; border-bottom: 0.2mm solid #dfdce8; }
th { font-weight: 600; background: #f5f4f8; }
tr { break-inside: avoid; }
.hint { font-size: 9pt; color: #6b6777; }
.cards { border-top: 0.25mm dashed #a7a2b5; }
.card { display: grid; grid-template-columns: 1fr 1fr; min-height: 42mm; break-inside: avoid; border: 0.25mm dashed #a7a2b5; border-top: 0; }
.card > div { display: flex; flex-direction: column; justify-content: center; gap: 2mm; padding: 5mm 6mm; min-width: 0; }
.card > div + div { border-inline-start: 0.2mm dotted #cfcbd9; }
.card p { margin: 0; }
.front { font-size: 12pt; line-height: 1.4; }
small { font-size: 8pt; line-height: 1.4; color: #6b6777; }
.proof { font-family: inherit; font-style: italic; }
.name { display: grid; grid-template-columns: 1fr 45mm; gap: 8mm; margin: 0 0 7mm; font-size: 9pt; color: #6b6777; }
.name span { border-bottom: 0.2mm solid #a7a2b5; padding-bottom: 1mm; }
.question { break-inside: avoid; margin-bottom: 6mm; }
.question > p { margin-bottom: 2mm; }
.question ul { list-style: none; margin: 0; padding-inline-start: 5mm; }
.question li { display: flex; gap: 3mm; align-items: baseline; padding: 0; margin-bottom: 1.8mm; }
.ring { flex: none; width: 5.4mm; height: 5.4mm; border: 0.25mm solid #8c879b; border-radius: 50%; font-size: 7.5pt; line-height: 4.9mm; text-align: center; color: #55505f; }
`
