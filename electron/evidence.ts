// Free checks that hold Claude's answers against the source text.
// No Node imports here, so the interface can use this too.

// A quote counts as found when each of its sentences appears word for word in the passage,
// ignoring case, spacing, curly quotes, dashes, ligatures and words hyphenated across line breaks
export function quoteFound(quote: string, passage: string): boolean {
  return createQuoteFinder(passage)(quote)
}

// For many quotes from one long text, which then only has to be prepared once.
// Claude often leaves out Markdown marks, so a quote that isn't found is looked for once more without them on both sides.
export function createQuoteFinder(passage: string): (quote: string) => boolean {
  const text = matchable(passage)
  let unmarked: string | undefined
  return (quote) => isIn(text, quote) || isIn((unmarked ??= matchable(withoutMarks(passage))), withoutMarks(quote))
}

function isIn(text: string, quote: string): boolean {
  const parts = quote
    .split(/\.\.\.|…|(?<=[.!?])\s+/)
    .map((part) => trimmed(matchable(part)))
    .filter(isDistinctive)
  return parts.length > 0 && parts.every((part) => text.includes(part))
}

const trimmed = (part: string) => part.replace(/^["'\s]+|["'\s.!?;:,]+$/g, '')

// Whole lines and table rows prove something however short they are: "No smoking.", "| gato | cat |"
export function createLineFinder(passage: string): (quote: string) => boolean {
  const key = (line: string) => trimmed(matchable(withoutMarks(line)).replace(/^[|\s]+|[|\s]+$/g, ''))
  const lines = new Set(passage.split('\n').flatMap((line) => [key(line), key(line.replace(/^\s*\d{1,3}[.)]\s+/, ''))]))
  return (quote) => /\p{L}/u.test(quote) && lines.has(key(quote))
}

// Markdown marks: quote, heading and list marks at the start of a line, code and emphasis marks, and links except for their text.
// snake_case, 2*3 and 2**3 keep theirs. Everything a match covers can be left out.
const LINK_TARGET = String.raw`\((?:[^()\s]|\([^()\s]{0,200}\)){1,1000}\)`
export const MARKS = new RegExp(
  [
    String.raw`^[^\S\n]*(?:>[^\S\n]*)+(?:(?:#{1,6}|[*+•-])(?=\s))?`,
    String.raw`^[^\S\n]*(?:#{1,6}|[*+•-])(?=\s)`,
    String.raw`\\(?=[\\*_\x60#>|[\]()~+.!{}-])`,
    String.raw`\x60+|~~`,
    String.raw`(?<![\d*])\*{2,}|(?<!\*)\*{2,}(?![\d*])`,
    String.raw`(?<![\p{L}\p{N})*])\*(?=[^\s*])|(?<=[^\s*])\*(?![\p{L}\p{N}(*])`,
    String.raw`(?<![\p{L}\p{N}_])_+|(?<!_)_+(?![\p{L}\p{N}_])`,
    String.raw`!?\[(?=[^[\]\n]{0,300}\]${LINK_TARGET})|\](?=\()(?<=\[[^[\]\n]{0,300}\])${LINK_TARGET}`,
  ].join('|'),
  'gmu'
)

export const withoutMarks = (text: string) => text.replace(MARKS, '')

// One or two words could match anywhere, so they prove nothing. Table rows are short but specific:
// "Paris,2100000,105" has no spaces, and "| Coffee | 3.50 |" only two values.
export function isDistinctive(part: string): boolean {
  // Chinese, Japanese and Thai don't put spaces between words, which are about two characters long
  const unspaced = part.match(UNSPACED)?.length ?? 0
  const words = (part.replace(UNSPACED, ' ').match(/[\p{L}\p{N}]+/gu)?.length ?? 0) + Math.floor(unspaced / 2)
  return words >= 3 || (words === 2 && /[|,;]/.test(part) && /\d/.test(part))
}

export const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/gu

function matchable(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[‐‑‒–—―]/g, '-')
    .replace(/-\s*\n\s*/g, '')
    .replace(/-/g, ' ')
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim()
}

// Up to here a whole number may be spelled out in the source ("eleven farmers") or just count list items
const LARGEST_UNCHECKED = 20

// Numbers in `text` that none of the sources contain. A number Claude made up or got wrong is the most harmful kind of mistake.
export function unknownNumbers(text: string, known: Set<string>): string[] {
  return numbers(joinThousands(text)).filter((n) => !known.has(n) && (Number(n) > LARGEST_UNCHECKED || n.includes('.')))
}

export function knownNumbers(...sources: string[]): Set<string> {
  // "2019 400 people" would join into one number, so the untouched text counts too
  return new Set(sources.flatMap((source) => [...numbers(source), ...numbers(joinThousands(source)), ...tableCells(source).flatMap(numbers), ...shortYears(source), ...writtenOut(source)]))
}

// "40K" and "40 thousand" also say 40,000, and "4.5 million" says 4,500,000
function writtenOut(source: string): string[] {
  const found = source.matchAll(/(?<![\d.,])(\d{1,3}(?:[.,]\d{1,2})?)(?:\s?(k|thousand|bin)|\s?(million|milyon)|\s?(billion|milyar))(?![\p{L}\d])/giu)
  return [...found].map(([, n, thousand, million]) => String(Math.round(Number(n.replace(',', '.')) * (thousand ? 1e3 : million ? 1e6 : 1e9))))
}

// Years the source shortens: "1939–45" also says 1945, and "the 1970s and 80s" also says 1980
function shortYears(source: string): string[] {
  const ranges = [...source.matchAll(/(?<!\d)(1\d|20)(\d\d)\s?[-‐‑–—/]\s?(\d\d)(?![\d.,]*\d)/g)].filter(([, , from, to]) => Number(to) > Number(from))
  const decades = [...source.matchAll(/(?<!\d)(1\d|20)\d0['’]?s\b[^.\n]{0,20}?(?<!\d)['’]?(\d0)['’]?s\b/g)]
  return [...ranges.map(([, century, , to]) => century + to), ...decades.map(([, century, decade]) => century + decade)]
}

// In a row like "East,2025,960,48000" a comma separates numbers instead of belonging to one
function tableCells(source: string): string[] {
  const isRow = (line: string) => (line.match(/[,;\t|](?!\s)/g)?.length ?? 0) >= 2 || /^[^\s,;]+[,;][^\s,;]+$/.test(line.trim())
  return source.split('\n').filter(isRow).flatMap((line) => line.split(/[,;\t|]/))
}

// "1,000,000", "1.000.000" and "1 000 000" are the same number
const joinThousands = (text: string) => text.replace(/(?<=\d)[.,'’\s](?=\d{3}(?!\d))/g, '')

// "3,50" and "3.5" are the same number, and so are ".05" and "0.05"
const numbers = (text: string) => (text.match(/\d+(?:[.,]\d+)?|(?<![\w.])\.\d+/g) ?? []).map((n) => String(Number(n.replace(',', '.'))))
