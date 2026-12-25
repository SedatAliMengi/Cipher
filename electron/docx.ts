import JSZip from 'jszip'
import type { Span } from './markdownParts'
import { columnShares, isRtl, isWide, type Paper, type PaperPart } from './paper'

// A Word document written by hand: a ZIP of XML files. Word is strict about the order of elements inside w:pPr, w:rPr,
// w:tblPr and friends, and offers to "repair" a file that has them in another order.

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

// Sizes in twentieths of a point; A4
const SHORT = 11906
const LONG = 16838
const MARGIN = 1247
const STEP = 360

const BULLETS = 1
const NUMBERS = 2
const QUIZ = 3

export async function docxFile(paper: Paper): Promise<Buffer> {
  const zip = new JSZip()
  const body = documentBody(paper)
  // A Word file has no entries for its folders
  const add = (name: string, xml: string) => zip.file(name, xml, { createFolders: false })
  add('[Content_Types].xml', CONTENT_TYPES)
  add('_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RELS}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`)
  add('docProps/core.xml', `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${escape(paper.title)}</dc:title><dc:creator>Cipher</dc:creator></cp:coreProperties>`)
  add('word/document.xml', `${XML}<w:document ${W}><w:body>${body.xml}</w:body></w:document>`)
  add('word/_rels/document.xml.rels', body.rels)
  add('word/styles.xml', STYLES)
  add('word/numbering.xml', body.numbering)
  add('word/settings.xml', SETTINGS)
  add('word/footer1.xml', FOOTER)
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
}

function documentBody(paper: Paper): { xml: string; rels: string; numbering: string } {
  const wide = isWide(paper)
  const [pageWidth, pageHeight] = wide ? [LONG, SHORT] : [SHORT, LONG]
  const textWidth = pageWidth - 2 * MARGIN
  const links = new Map<string, string>()
  // Every numbered list counts for itself: a w:num of its own that says where it starts
  const starts: { level: number; start: number }[] = []
  const startNumbers = (level: number, start: number) => QUIZ + starts.push({ level, start })

  const run = (span: Span, rtl: boolean) => {
    const style = `${span.code ? '<w:rStyle w:val="CodeText"/>' : span.href ? '<w:rStyle w:val="Hyperlink"/>' : ''}${span.bold ? '<w:b/><w:bCs/>' : ''}${span.italic ? '<w:i/><w:iCs/>' : ''}${rtl ? '<w:rtl/>' : ''}`
    const xml = `<w:r>${style ? `<w:rPr>${style}</w:rPr>` : ''}${runText(span.text)}</w:r>`
    const target = span.href && linkTarget(span.href)
    if (!target) return xml
    if (!links.has(target)) links.set(target, `rId${links.size + 10}`)
    return `<w:hyperlink r:id="${links.get(target)}" w:history="1">${xml}</w:hyperlink>`
  }

  // `before` and `after` are the properties that come before and after w:bidi
  const paragraph = (spans: Span[], style = '', before = '', after = '') => {
    const rtl = isRtl(spans.map((s) => s.text).join(''))
    const properties = `${style && `<w:pStyle w:val="${style}"/>`}${before}${rtl ? '<w:bidi/>' : ''}${after}`
    return `<w:p>${properties && `<w:pPr>${properties}</w:pPr>`}${spans.map((s) => run(s, rtl)).join('')}</w:p>`
  }
  const plain = (text: string, style?: string, before?: string, after?: string) => paragraph([{ text }], style, before, after)
  const numbered = (id: number, level: number) => `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${id}"/></w:numPr>`

  // Every cell comes as finished paragraphs
  const table = (head: string[], rows: string[][], widths: number[]) => {
    const row = (cells: string[], properties: string) =>
      `<w:tr><w:trPr>${properties}</w:trPr>${cells.map((cell, i) => `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/></w:tcPr>${cell}</w:tc>`).join('')}</w:tr>`
    return `<w:tbl><w:tblPr><w:tblStyle w:val="CipherTable"/><w:tblW w:w="${widths.reduce((a, b) => a + b)}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblLook w:val="0020" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${row(head, '<w:cantSplit/><w:tblHeader/>')}${rows.map((cells) => row(cells, '<w:cantSplit/>')).join('')}</w:tbl>${plain('', 'AfterTable')}`
  }

  const list = (items: Extract<PaperPart, { type: 'list' }>['items']) => {
    const counters: { id: number; last: number }[] = []
    return items.map(({ spans, depth, number, quote }, i) => {
      const level = Math.min(depth, 8)
      let id = BULLETS
      if (number !== undefined) {
        const known = counters[level]
        id = known && number === known.last + 1 ? known.id : startNumbers(level, number)
        counters[level] = { id, last: number }
      }
      counters.length = Math.min(counters.length, level + 1)
      const last = i === items.length - 1 && !quote
      const item = paragraph(spans, 'ListParagraph', `${quote ? '<w:keepNext/>' : ''}${numbered(id, level)}`, last ? '<w:spacing w:after="180"/>' : '')
      return quote ? item + plain(quote, 'Quote', '', `<w:ind w:left="${STEP * (level + 1)}"/>`) : item
    }).join('')
  }

  const partXml = (part: PaperPart): string => {
    switch (part.type) {
      case 'heading':
        return paragraph(part.spans, `Heading${Math.min(part.level, 4)}`, part.newPage ? '<w:pageBreakBefore/>' : '')
      case 'paragraph':
        return paragraph(part.spans, part.lead ? 'Lead' : '')
      case 'quote':
        return paragraph(part.spans, 'Quote')
      case 'code':
        return plain(part.text, 'Code')
      case 'rule':
        return plain('', '', '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="C9C6D3"/></w:pBdr>')
      case 'list':
        return list(part.items)
      case 'table': {
        const cells = [part.head, ...part.rows]
        const widths = columnShares(cells).map((share) => Math.floor(share * textWidth))
        const [head, ...rows] = cells.map((row) => row.map((spans) => paragraph(spans, 'TableText')))
        return table(head, rows, widths)
      }
      case 'questions': {
        const nameLine = `<w:p><w:pPr><w:pStyle w:val="NameLine"/><w:tabs><w:tab w:val="left" w:leader="underscore" w:pos="${textWidth - 2800}"/><w:tab w:val="left" w:pos="${textWidth - 2500}"/><w:tab w:val="right" w:leader="underscore" w:pos="${textWidth}"/></w:tabs></w:pPr><w:r><w:t xml:space="preserve">Name </w:t></w:r><w:r><w:tab/></w:r><w:r><w:tab/></w:r><w:r><w:t xml:space="preserve">Score </w:t></w:r><w:r><w:tab/></w:r></w:p>`
        return nameLine + part.items.map((q) => {
          const last = q.options.length - 1
          return plain(q.question, 'Question', `<w:keepNext/><w:keepLines/>${numbered(QUIZ, 0)}`)
            + q.options.map((option, n) => plain(option, 'ListParagraph', `${n < last ? '<w:keepNext/>' : ''}<w:keepLines/>${numbered(QUIZ, 1)}`)).join('')
        }).join('')
      }
      case 'cards': {
        const half = Math.floor(textWidth / 2)
        const rows = part.items.map((c) => [
          `${c.topic ? plain(c.topic, 'CardNote') : ''}${paragraph([{ text: c.front, bold: true }], 'TableText')}`,
          `${plain(c.back, 'TableText')}${c.quote ? plain(c.quote, 'CardNote') : ''}`,
        ])
        return table([plain('Front', 'TableText'), plain('Back', 'TableText')], rows, [half, half])
      }
    }
  }

  const head = [
    paper.showTitle ? plain(paper.title, 'Title') : '',
    paper.subtitle ? plain(paper.subtitle, 'Subtitle') : '',
    paper.kind ? plain(paper.kind, 'Kind') : '',
  ]
  const page = `<w:sectPr><w:footerReference w:type="default" r:id="rId4"/><w:pgSz w:w="${pageWidth}" w:h="${pageHeight}"${wide ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${MARGIN}" w:right="${MARGIN}" w:bottom="${MARGIN}" w:left="${MARGIN}" w:header="709" w:footer="600" w:gutter="0"/><w:cols w:space="708"/></w:sectPr>`
  const xml = [...head, ...paper.parts.map(partXml), page].join('')

  const linkRels = [...links].map(([target, id]) => `<Relationship Id="${id}" Type="${RELS}/hyperlink" Target="${escape(target)}" TargetMode="External"/>`)
  const parts = ['styles', 'numbering', 'settings', 'footer1'].map((name, i) => `<Relationship Id="rId${i + 1}" Type="${RELS}/${name === 'footer1' ? 'footer' : name}" Target="${name}.xml"/>`)
  return {
    xml,
    rels: `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${[...parts, ...linkRels].join('')}</Relationships>`,
    numbering: numberingXml(starts),
  }
}

const runText = (text: string) =>
  text
    .split(/(\t|\r\n|\r|\n)/)
    .map((piece) => (piece === '\t' ? '<w:tab/>' : /^[\r\n]/.test(piece) ? '<w:br/>' : piece && `<w:t xml:space="preserve">${escape(piece)}</w:t>`))
    .join('')

// Characters XML doesn't allow (control characters, halves of emoji) would make the file unreadable
function escape(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|\p{Cs}/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function linkTarget(href: string): string | null {
  try {
    return new URL(href).href
  } catch {
    return null
  }
}

// --- The parts that are the same in every file --------------------------------------

const CONTENT_TYPES = `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>${['styles', 'numbering', 'settings'].map((name) => `<Override PartName="/word/${name}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${name}+xml"/>`).join('')}<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`

// Without the compatibility mode, Word opens the file as one from an old version
const SETTINGS = `${XML}<w:settings ${W}><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`

const FOOTER = `${XML}<w:ftr ${W}><w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`

type Style = { id: string; name?: string; basedOn?: string; next?: string; paragraph?: string; run?: string }
const size = (points: number) => `<w:sz w:val="${points * 2}"/><w:szCs w:val="${points * 2}"/>`
const BOLD = '<w:b/><w:bCs/>'
const GREY = '<w:color w:val="5F5B6B"/>'
const spacing = (before: number, after: number, line = 276) => `<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/>`
const heading = (level: number, points: number, before: number): Style => ({
  id: `Heading${level}`,
  name: `heading ${level}`,
  next: 'Normal',
  paragraph: `<w:keepNext/><w:keepLines/>${spacing(before, 80, 252)}<w:outlineLvl w:val="${level - 1}"/>`,
  run: BOLD + '<w:color w:val="1F1B2E"/>' + size(points),
})

const PARAGRAPH_STYLES: Style[] = [
  { id: 'Title', next: 'Normal', paragraph: `<w:keepNext/>${spacing(0, 80, 240)}`, run: BOLD + '<w:color w:val="1F1B2E"/>' + size(24) },
  { id: 'Subtitle', next: 'Normal', paragraph: spacing(0, 80, 252), run: GREY + size(14) },
  { id: 'Kind', next: 'Normal', paragraph: `<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="8" w:color="C9C6D3"/></w:pBdr>${spacing(0, 280)}`, run: GREY + size(10) },
  { id: 'Lead', next: 'Normal', paragraph: spacing(0, 200), run: size(13) },
  heading(1, 16, 360),
  heading(2, 13, 280),
  heading(3, 11.5, 240),
  heading(4, 11, 200),
  { id: 'ListParagraph', name: 'List Paragraph', paragraph: spacing(0, 80) },
  { id: 'Quote', paragraph: `<w:pBdr><w:left w:val="single" w:sz="12" w:space="10" w:color="C9C6D3"/></w:pBdr>${spacing(0, 160)}<w:ind w:left="${STEP}"/>`, run: '<w:i/><w:iCs/>' + GREY },
  { id: 'Code', paragraph: `<w:shd w:val="clear" w:color="auto" w:fill="F4F3F7"/>${spacing(200, 200, 252)}`, run: '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:noProof/>' + size(9.5) },
  { id: 'TableText', name: 'Table Text', paragraph: spacing(50, 50, 252), run: size(10) },
  { id: 'AfterTable', name: 'After Table', paragraph: spacing(0, 60, 240), run: size(6) },
  { id: 'CardNote', name: 'Card Note', paragraph: spacing(50, 50, 240), run: GREY + size(8.5) },
  { id: 'Question', next: 'ListParagraph', paragraph: spacing(260, 100), run: BOLD },
  { id: 'NameLine', name: 'Name Line', paragraph: spacing(120, 200), run: GREY + size(10) },
  { id: 'Footer', name: 'footer', paragraph: `${spacing(0, 0, 240)}<w:jc w:val="center"/>`, run: GREY + size(9) },
]

const STYLES = `${XML}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Arial"/>${size(11)}</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr>${spacing(0, 140)}</w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>${PARAGRAPH_STYLES.map(
  (s) =>
    `<w:style w:type="paragraph" w:styleId="${s.id}"><w:name w:val="${s.name ?? s.id}"/><w:basedOn w:val="Normal"/>${s.next ? `<w:next w:val="${s.next}"/>` : ''}<w:qFormat/>${s.paragraph ? `<w:pPr>${s.paragraph}</w:pPr>` : ''}${s.run ? `<w:rPr>${s.run}</w:rPr>` : ''}</w:style>`
).join('')}<w:style w:type="character" w:styleId="CodeText"><w:name w:val="Code Text"/><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/></w:rPr></w:style><w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0B5CAD"/><w:u w:val="single"/></w:rPr></w:style><w:style w:type="table" w:styleId="CipherTable"><w:name w:val="Cipher Table"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="C9C6D3"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="C9C6D3"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="E3E1EA"/></w:tblBorders></w:tblPr><w:tblStylePr w:type="firstRow"><w:rPr>${BOLD}</w:rPr><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="F4F3F7"/></w:tcPr></w:tblStylePr></w:style></w:styles>`

function numberingXml(starts: { level: number; start: number }[]): string {
  const levels = (format: (level: number) => { kind: string; text: string }) =>
    Array.from({ length: 9 }, (_, level) => {
      const { kind, text } = format(level)
      return `<w:lvl w:ilvl="${level}"><w:start w:val="1"/><w:numFmt w:val="${kind}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${STEP * (level + 1)}" w:hanging="${STEP}"/></w:pPr></w:lvl>`
    }).join('')
  const kinds = [
    levels((level) => ({ kind: 'bullet', text: level % 2 ? '–' : '•' })),
    levels((level) => ({ kind: 'decimal', text: `%${level + 1}.` })),
    levels((level) => ({ kind: level ? 'upperLetter' : 'decimal', text: `%${level + 1}.` })),
  ]
  const abstract = kinds.map((xml, i) => `<w:abstractNum w:abstractNumId="${i + 1}"><w:multiLevelType w:val="multilevel"/>${xml}</w:abstractNum>`)
  const fixed = [BULLETS, NUMBERS, QUIZ].map((id) => `<w:num w:numId="${id}"><w:abstractNumId w:val="${id}"/></w:num>`)
  const own = starts.map(({ level, start }, i) => `<w:num w:numId="${QUIZ + 1 + i}"><w:abstractNumId w:val="${NUMBERS}"/><w:lvlOverride w:ilvl="${level}"><w:startOverride w:val="${start}"/></w:lvlOverride></w:num>`)
  return `${XML}<w:numbering ${W}>${[...abstract, ...fixed, ...own].join('')}</w:numbering>`
}
