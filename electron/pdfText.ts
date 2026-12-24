// Makes a PDF's text read like the document it came from. A PDF only stores where each piece of text sits on the page,
// so paragraphs and headings have to be recognised by the space around them.

// A piece of text as the PDF engine reports it: transform[4] and [5] are its position, counted from the bottom left
export type TextItem = { str: string; width: number; height: number; transform: number[] }
export type PdfPage = { text: string; items: TextItem[] }
type Line = { text: string; first: string; x: number; y: number; right: number; height: number }

// Puts a blank line before every paragraph and heading. Only spacing changes, never a word, so quotes still match.
export function addParagraphs(text: string, items: TextItem[]): string {
  const lines = toLines(items)
  const spacing = usualSpacing(lines)
  let result = ''
  let done = 0
  let cursor = 0
  lines.forEach((line, i) => {
    // Both come in the same order; a line that isn't found nearby is left as it is
    const at = text.indexOf(line.first, cursor)
    if (at < 0 || at > cursor + 2000) return
    cursor = at + line.first.length
    if (!i || !startsParagraph(lines, i, spacing) || !/\n[^\S\n]*$/.test(text.slice(done, at))) return
    result += `${text.slice(done, at).trimEnd()}\n\n`
    done = at
  })
  return result + text.slice(done)
}

function toLines(items: TextItem[]): Line[] {
  const lines: Line[] = []
  for (const { str, width, height, transform } of items) {
    if (!str.trim()) continue
    const [x, y] = [transform[4], transform[5]]
    const last = lines[lines.length - 1]
    // Small raised numbers belong to the line they are in
    if (last && Math.abs(last.y - y) < 0.6 * Math.max(height, last.height) && x >= last.x) {
      last.text += ` ${str}`
      last.right = Math.max(last.right, x + width)
      last.height = Math.max(last.height, height)
    } else lines.push({ text: str, first: str.trim(), x, y, right: x + width, height })
  }
  return lines
}

const sizeOf = (line: Line) => Math.round(line.height)

// The most common distance between two lines, for every size of text
function usualSpacing(lines: Line[]): Map<number, number> {
  const counts = new Map<number, Map<number, number>>()
  lines.forEach((line, i) => {
    const gap = i ? Math.round(lines[i - 1].y - line.y) : 0
    if (gap <= 0 || sizeOf(lines[i - 1]) !== sizeOf(line)) return
    const gaps = counts.get(sizeOf(line)) ?? new Map<number, number>()
    counts.set(sizeOf(line), gaps.set(gap, (gaps.get(gap) ?? 0) + 1))
  })
  return new Map([...counts].map(([size, gaps]) => [size, [...gaps].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]]))
}

function startsParagraph(lines: Line[], i: number, spacing: Map<number, number>): boolean {
  const [before, line] = [lines[i - 1], lines[i]]
  const gap = before.y - line.y
  // The next column or box. A sentence that runs on into it stays in one piece.
  if (gap <= 0) return !/^\p{Ll}/u.test(line.text) && !/[,;-]$/.test(before.text.trim())
  if (Math.abs(before.height - line.height) > 0.12 * Math.max(before.height, line.height)) return true
  if (gap > 1.4 * (spacing.get(sizeOf(line)) ?? line.height * 1.3)) return true
  // No extra space, but the line before ended its sentence well before the edge
  const edge = Math.max(line.right, lines[i - 2]?.x === before.x ? lines[i - 2].right : 0)
  return /[.!?]["'”’)]?(?:\s*\[\s*\d+\s*\])*$/.test(before.text.trim()) && /^["'“‘(]?\p{Lu}/u.test(line.text) && before.right - before.x < 0.8 * (edge - before.x)
}

// --- Web pages saved as a PDF ---

const FOOTER_LINKS =
  /\b(?:privacy policy|cookie (?:statement|policy|settings)|terms of (?:use|service)|about wikipedia|about us|disclaimers?|contact (?:wikipedia|us)|legal & safety contacts|code of conduct|developers|statistics|mobile view|accessibility|sitemap|help cent(?:er|re))\b/gi
const FROM_WIKIPEDIA = /^From Wikipedia, the free encyclopedia$/
const WIKIPEDIA_MENU = /^(?:Article|Talk|Read|Edit|View source|View history|Tools|Appearance|hide|show|\s)+$/
const APPEARANCE_PANEL = /^(?:Text|Width|Color \(beta\)|Small|Standard|Large|Wide|Automatic|Light|Dark)$/
const EDIT_LINK = /\s*\[ ?(?:edit|edit source) ?\]$/

// Takes out menus and footers. A line only goes when all of it is known menu text, so sentences are never touched.
export function withoutWebMenus(text: string): string {
  const lines = text.split('\n')
  const start = lines.findIndex((line) => FROM_WIKIPEDIA.test(line.trim()))
  // Three or more footer links and nothing else
  const isFooter = (line: string) => (line.match(FOOTER_LINKS) ?? []).length >= 3 && !/[\p{L}\d]/u.test(line.replace(FOOTER_LINKS, ''))
  if (start < 0) return tidy(lines.filter((line) => !isFooter(line)))

  const headings = lines.filter((line) => EDIT_LINK.test(line)).map((line) => line.replace(EDIT_LINK, '').trim())
  const contents = ['(Top)', 'See also', 'Notes', 'References', 'Further reading', 'External links', ...headings]
  // Where a menu that spans several lines is still going on
  let inside: 'contents' | 'appearance' | 'licence' | null = null
  const kept = lines.flatMap((raw) => {
    const line = raw.trim()
    if (!line) {
      if (inside === 'licence') inside = null
      return [raw]
    }
    if (inside === 'licence') return []
    // Long entries are spread over several lines
    if (inside === 'contents' && contents.some((heading) => heading.includes(line))) return []
    if (inside === 'appearance' && APPEARANCE_PANEL.test(line)) return []
    inside = null
    if (/^Contents(?: hide)?$/.test(line)) inside = 'contents'
    else if (/^Text is available under the Creative Commons/.test(line)) inside = 'licence'
    else if (WIKIPEDIA_MENU.test(line) && /\s|^Appearance$/.test(line)) inside = 'appearance'
    if (inside || isFooter(line) || FROM_WIKIPEDIA.test(line) || /^This page was last edited on /.test(line) || /^(?:\[ ?(?:show|hide) ?\]|[·\s])+$/.test(line)) return []
    return [raw.replace(EDIT_LINK, '').replace(/ \d+ languages$/, '')]
  })
  return tidy(kept)
}

const tidy = (lines: string[]) => lines.join('\n').replace(/\n(?:[^\S\n]*\n){2,}/g, '\n\n').trim()

// --- Headings, page headers and page numbers, for clean text ---

type Heading = { text: string; size: number }
const HEADING_CHARS = 200

// Stands before a heading, once for every level. A real "#" could be part of the text.
export const HEADING_MARK = '\u0001'

// Like the text other modes get, with headings marked, tabs between the cells of a table, and without the lines that
// are repeated on every page
export function pagesToMarkdown(pages: PdfPage[]): string {
  const headings = findHeadings(pages)
  const kept = withoutRunningLines(pages.map(({ text, items }) => addParagraphs(withCellTabs(text, items), items)), headings)
  return markHeadings(withoutWebMenus(kept.join('\n\n').split('\0').join('')), headings.flat())
}

// A gap much wider than a space, between two pieces of text on one line
function withCellTabs(text: string, items: TextItem[]): string {
  let result = ''
  let done = 0
  let before: TextItem | undefined
  for (const item of items) {
    const piece = item.str.trim()
    if (!piece) continue
    const at = text.indexOf(piece, done)
    if (at < 0 || at > done + 2000) continue
    const between = text.slice(done, at)
    const gap = before ? item.transform[4] - before.transform[4] - before.width : 0
    const isCell = before && Math.abs(before.transform[5] - item.transform[5]) < 2 && gap > 1.5 * Math.max(item.height, before.height) && /^[^\S\n]*$/.test(between)
    result += (isCell ? '\t' : between) + piece
    done = at + piece.length
    before = item
  }
  return result + text.slice(done)
}

// Text that is clearly larger than most of the document, for every page
function findHeadings(pages: PdfPage[]): Heading[][] {
  const chars = new Map<number, number>()
  const sizeOfItem = (item: TextItem) => Math.round(item.height * 2) / 2
  for (const item of pages.flatMap((page) => page.items)) chars.set(sizeOfItem(item), (chars.get(sizeOfItem(item)) ?? 0) + item.str.trim().length)
  const usual = [...chars].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0
  const isLarge = (item: TextItem) => sizeOfItem(item) >= usual * 1.15

  return pages.map(({ items }) => {
    const spacing = usualSpacing(toLines(items))
    // A large first letter doesn't make a line a heading
    const large = toLines(items.filter((item) => isLarge(item) && item.str.trim().length > 1))
    return large.flatMap((line, i) => (i && !startsParagraph(large, i, spacing) ? [] : [{ text: squash(line.text.replace(EDIT_LINK, '')), size: sizeOf(line) }]))
  })
}

const squash = (text: string) => text.replace(/\s+/g, '')

function markHeadings(text: string, headings: Heading[]): string {
  const blocks = text.split(/\n{2,}/)
  const starts = blocks.map((block) => squash(block.slice(0, HEADING_CHARS * 2)))
  const found = new Map<number, number>()
  let next = 0
  for (const { text: heading, size } of headings) {
    if (!/\p{L}/u.test(heading)) continue
    // Both are in the same order. A page header that was taken out isn't found, and is skipped.
    const at = starts.findIndex((start, i) => i >= next && start.startsWith(heading))
    if (at < 0) continue
    next = at + 1
    if (blocks[at].length <= HEADING_CHARS) found.set(at, size)
  }
  const sizes = [...new Set(found.values())].sort((a, b) => b - a)
  const level = (size: number) => Math.min(sizes.indexOf(size) + 1, 3)
  return blocks.map((block, i) => (found.has(i) ? `${HEADING_MARK.repeat(level(found.get(i) as number))} ${block.replace(/\s+/g, ' ').trim()}` : block)).join('\n\n')
}

// Page headers, footers and page numbers: lines at the edge of a page that come back on many pages
function withoutRunningLines(pages: string[], headings: Heading[][]): string[] {
  const edges = pages.map((page, i) => {
    const large = new Set(headings[i].map((heading) => heading.text))
    const lines = page.split('\n')
    const filled = lines.flatMap((line, at) => (line.trim() ? [at] : []))
    return [...new Set([...filled.slice(0, 2), ...filled.slice(-2)])].map((at) => ({ at, keys: runningKeys(lines[at].trim(), i + 1, large.has(squash(lines[at]))) }))
  })
  const counts = new Map<string, number>()
  for (const key of edges.flatMap((lines) => [...new Set(lines.flatMap((line) => line.keys))])) counts.set(key, (counts.get(key) ?? 0) + 1)
  const isRunning = (key: string) => (counts.get(key) ?? 0) >= Math.max(/\p{L}/u.test(key) ? 3 : 2, pages.length * 0.4)

  return pages.map((page, i) => {
    const removed = new Set(edges[i].filter(({ keys }) => keys.some(isRunning)).map(({ at }) => at))
    return removed.size ? page.split('\n').filter((_, at) => !removed.has(at)).join('\n') : page
  })
}

// The line itself, and when it holds a page number, once more with that number relative to the page, so that
// "Page 3 of 9" and "Page 4 of 9" match. "Week 3" and "Week 4" don't: other numbered lines are part of the text.
function runningKeys(line: string, page: number, isLarge: boolean): string[] {
  const raw = /\p{L}/u.test(line) ? [line] : []
  if (isLarge) return raw
  return [...raw, ...[...line.matchAll(PAGE_NUMBER)].map((m) => `${line.slice(0, m.index)}<${Number(m[0]) - page}>${line.slice(m.index + m[0].length)}`)]
}

// A number that is alone on its line ("3", "- 3 -", "3 / 9"), comes after a word for page, or is set apart by a bar ("Report | 3")
const PAGE_NUMBER = new RegExp(
  [
    String.raw`(?<=^[^\p{L}\p{N}]*)\d{1,4}(?=[^\p{L}\p{N}]*(?:\/[^\p{L}\p{N}]*\d{1,4}[^\p{L}\p{N}]*)?$)`,
    String.raw`(?<=(?<!\p{L})(?:page|pg|p|sayfa|s|seite|página|pagina|pág|strona|str|sida|side|sivu|oldal|страница|стр)\.?\s*)\d{1,4}(?!\p{N})`,
    String.raw`(?<=\|\s*)\d{1,4}(?=\s*$)|(?<=^\s*)\d{1,4}(?=\s*\|)`,
    String.raw`(?<=第?\s*)\d{1,4}(?=\s*(?:页|頁|ページ))`,
  ].join('|'),
  'giu'
)
