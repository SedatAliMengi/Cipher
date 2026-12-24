import { isDistinctive, MARKS, withoutMarks } from '../../../electron/evidence'

export type Range = { start: number; end: number }
// `complete` is false when only some sentences of the quote were located
export type QuoteMatch = { ranges: Range[]; complete: boolean }

type Normalized = { text: string; starts: number[]; ends: number[] }

// Finds where a quote sits in the original passage. Follows the same rules as quoteFound in electron/evidence.ts,
// which decided that the quote is real, but keeps track of the original positions so they can be highlighted.
export function locateQuote(quote: string, passage: string): QuoteMatch {
  const asWritten = locate(quote, passage, normalize(passage))
  if (asWritten.complete) return asWritten
  const unmarked = locate(withoutMarks(quote), passage, normalize(passage, [...passage.matchAll(MARKS)].map((m) => ({ start: m.index, end: m.index + m[0].length }))))
  return unmarked.complete || !asWritten.ranges.length ? unmarked : asWritten
}

function locate(quote: string, passage: string, text: Normalized): QuoteMatch {
  const ranges: Range[] = []
  let complete = true
  let cursor = 0

  const find = (part: string) => {
    const at = text.text.indexOf(part, cursor)
    const index = at >= 0 ? at : text.text.indexOf(part)
    if (index < 0) return false
    cursor = index + part.length
    ranges.push({ start: text.starts[index], end: withClosingPunctuation(passage, text.ends[cursor - 1]) })
    return true
  }

  for (const segment of quote.split(/\.\.\.|…/)) {
    const whole = searchable(segment)
    // The engine skips these too
    if (!isDistinctive(whole)) continue
    // In one piece when possible, so very short sentences in the middle are highlighted as well
    if (find(whole)) continue
    for (const sentence of segment.split(/(?<=[.!?])\s+/).map(searchable)) {
      if (isDistinctive(sentence) && !find(sentence)) complete = false
    }
  }

  return { ranges: merge(ranges, passage), complete: complete && ranges.length > 0 }
}

const searchable = (part: string) => normalize(part).text.replace(/^["'\s]+|["'\s.!?;:,]+$/g, '')

// Every character of `text` remembers which stretch of the original it came from. `skipped` stretches are left out.
function normalize(original: string, skipped: Range[] = []): Normalized {
  const chars: string[] = []
  const starts: number[] = []
  const ends: number[] = []

  // A letter and its combining marks are normalized together (é written as e + ´); one ligature can become several letters
  let skip = 0
  for (const match of original.matchAll(/[^\p{M}]\p{M}*|\p{M}+/gu)) {
    while (skip < skipped.length && skipped[skip].end <= match.index) skip++
    if (skip < skipped.length && skipped[skip].start <= match.index) continue
    const plain = match[0]
      .normalize('NFKC')
      .replace(/[‐‑‒–—―]/g, '-')
      .replace(/[‘’‚‛′]/g, "'")
      .replace(/[“”„‟″]/g, '"')
      .toLowerCase()
      // Lowercasing letter by letter can't know that a sigma ends its word
      .replace(/ς/g, 'σ')
    for (let i = 0; i < plain.length; i++) {
      chars.push(plain[i])
      starts.push(match.index)
      ends.push(match.index + match[0].length)
    }
  }

  // Words hyphenated across a line break are joined; other hyphens and any spacing become one space
  const out: Normalized = { text: '', starts: [], ends: [] }
  for (const match of chars.join('').matchAll(/(-\s*\n\s*)|([-\s]+)|[^-\s]+/g)) {
    if (match[1]) continue
    const [from, to] = [match.index, match.index + match[0].length]
    if (match[2]) {
      out.text += ' '
      out.starts.push(starts[from])
      out.ends.push(ends[to - 1])
    } else {
      out.text += match[0]
      for (let i = from; i < to; i++) {
        out.starts.push(starts[i])
        out.ends.push(ends[i])
      }
    }
  }
  return out
}

// The full stop belongs to the sentence, so the marker covers it too, with the end of bold or italic text before it
function withClosingPunctuation(passage: string, end: number): number {
  return end + (/^[*_`]*[.!?]+["'”’]?/.exec(passage.slice(end, end + 9))?.[0].length ?? 0)
}

// Neighbouring sentences become one stroke; only spacing and punctuation may lie between them
function merge(ranges: Range[], passage: string): Range[] {
  const merged: Range[] = []
  for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
    const last = merged[merged.length - 1]
    if (last && (range.start <= last.end || /^[\s\p{P}]*$/u.test(passage.slice(last.end, range.start)))) last.end = Math.max(last.end, range.end)
    else merged.push({ ...range })
  }
  return merged
}
