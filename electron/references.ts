// Reference lists: where they are in a document, and what is in them. Found on this computer, without Claude.

const HEADING = new RegExp(
  `^(?:#{1,6} *)?(?:\\d{1,2}\\.? +)?(?:${[
    'references(?: and notes)?', 'reference list', 'general and cited references', 'bibliography', 'works cited', 'literature cited', 'citations', '(?:explanatory )?notes', 'footnotes', 'endnotes', 'sources', 'further reading',
    'kaynakça', 'kaynaklar', 'notlar', 'dipnotlar', 'özel', 'genel', 'konuyla ilgili yayınlar',
    'einzelnachweise', 'literatur(?:verzeichnis)?', 'références', 'notes et références', 'bibliographie', 'referencias', 'bibliografía', 'note e riferimenti', 'bibliografia',
  ].join('|')})\\s*:?$`,
  'iu'
)
// What only sources have
const MARKS = /\bdoi\b|\b(?:PMID|PMC|ISBN|ISSN|S2CID|OCLC|arXiv|CoRR)\b|\bRetrieved\b|\bErişim tarihi\b|\barşivlen|\bArchived from\b|\bpp?\. ?\d|\bsf?\. ?\d|\b\d+ ?\(\d+\) ?[:,] ?\d|\((?:19|20)\d\d[a-z]?(?:-\d\d-\d\d)?\)\./iu
const NUMBERED = /^\s*(?:[-*•] +)?(?:\[(\d{1,3})\]|(\d{1,3})\.)\s+/
const YEAR = /\b(?:1[5-9]|20)\d\d\b/
// Text that isn't a source may go on for this many characters (a wrapped line, a subheading) before the list counts as over
const MAX_GAP = 500
const MIN_SOURCES = 5

type Section = { start: number; end: number }

const isSource = (line: string) => MARKS.test(line) || /^\s*(?:\d{1,3}\.\s+|[-*•]\s+)?\^/.test(line) || (/^\s*(?:[-*•]|\[\d{1,3}\]|\d{1,3}\.)\s/.test(line) && YEAR.test(line))

// Line numbers of the lists, heading included. Only what follows a heading like "References" and really is full of sources.
function findSections(lines: string[]): Section[] {
  const sections: Section[] = []
  for (let i = 0; i < lines.length; i++) {
    if (!HEADING.test(lines[i].trim())) continue
    let sources = 0
    let gap = 0
    let end = i
    for (let j = i + 1; j < lines.length && gap <= MAX_GAP; j++) {
      if (isSource(lines[j])) {
        sources++
        gap = 0
        end = j
      } else gap += lines[j].trim().length
    }
    if (sources < MIN_SOURCES) continue
    // The rest of the last source, when lines are cut at a fixed width
    for (let more = 0; more < 2 && lines[end].length > 60 && lines[end + 1]?.trim() && lines[end + 1].length < 120; more++) end++
    sections.push({ start: i, end: end + 1 })
    i = end
  }
  return sections
}

// The document without its reference lists. One that is mostly a list of sources is left as it is, because the list is what it's about.
export function withoutReferences(text: string): string {
  const lines = text.split('\n')
  const sections = findSections(lines)
  if (!sections.length) return text
  const kept = lines.filter((_, i) => !sections.some(({ start, end }) => i >= start && i < end)).join('\n').replace(/\n{3,}/g, '\n\n').trim()
  return kept.length >= text.length * 0.2 ? kept : text
}

// Every source of a numbered list, complete and in order. Empty when the list isn't numbered from 1 without gaps, because then it can't be taken apart safely.
export function numberedReferences(text: string): string[] {
  const lines = text.split('\n')
  let longest: string[] = []
  for (const { start, end } of findSections(lines)) {
    const entries: string[] = []
    for (const line of lines.slice(start + 1, end)) {
      const number = NUMBERED.exec(line)
      if (number && Number(number[1] ?? number[2]) === entries.length + 1) entries.push(line.slice(number[0].length).trim())
      else if (entries.length && line.trim()) entries[entries.length - 1] += ` ${line.trim()}`
    }
    if (entries.length > longest.length) longest = entries
  }
  return longest.length >= MIN_SOURCES && longest.every((entry) => entry.length <= 1000) ? longest : []
}
