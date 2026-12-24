// Works out how much a number changed, so that Claude never has to calculate

type Amount = { value: number; unit: string; ambiguous: boolean }

// "₺1,250 million" -> 1250 and its unit. Null for anything that isn't one plain number.
function readAmount(text: string): Amount | null {
  const found = text.match(/\d(?:[\d.,'’\u00a0 ]*\d)?/g)
  if (found?.length !== 1) return null
  const digits = found[0].replace(/[\s\u00a0'’]/g, '')
  const at = text.indexOf(found[0])
  const negative = /[-−–]\s*[^\p{L}\d\s]?\s*$/u.test(text.slice(0, at)) || /^\s*\(.*\)\s*$/.test(text)
  const unit = (text.slice(0, at) + text.slice(at + found[0].length)).replace(/[-−–+()~≈\s\u00a0]/g, '').toLowerCase()
  const marks = digits.replace(/\d/g, '')
  // "1.250" can be 1250 or 1.25
  const ambiguous = marks.length === 1 && /^\d{1,3}[.,]\d{3}$/.test(digits) && !digits.startsWith('0')
  const last = Math.max(digits.lastIndexOf('.'), digits.lastIndexOf(','))
  const isDecimal = last >= 0 && !ambiguous && (new Set(marks).size === 2 || marks.length === 1)
  const plain = isDecimal ? `${digits.slice(0, last).replace(/[.,]/g, '')}.${digits.slice(last + 1)}` : digits.replace(/[.,]/g, '')
  const value = Number(plain)
  return Number.isFinite(value) ? { value: negative ? -value : value, unit, ambiguous } : null
}

// Numbers for two moments belong together only when they come from the same table or passage. Two sources can measure the same thing
// differently, and the difference between them isn't a change.
const SAME_PLACE_CHARS = 1000

export const areTogether = (one: string, other: string, documentText: string): boolean => distance(one, other, documentText) <= SAME_PLACE_CHARS

// How far apart the two numbers stand where they are closest
export function distance(one: string, other: string, documentText: string): number {
  const places = (text: string) => {
    const number = /\d(?:[\d.,'’\u00a0 ]*\d)?/.exec(text)?.[0]
    if (!number) return []
    const exact = new RegExp(`(?<![\\d.,])${number.replace(/[.]/g, '\\.')}(?![.,]?\\d)`, 'g')
    return [...documentText.matchAll(exact)].map((m) => m.index)
  }
  const [a, b] = [places(one), places(other)]
  let closest = Infinity
  for (let i = 0, j = 0; i < a.length && j < b.length; a[i] < b[j] ? i++ : j++) closest = Math.min(closest, Math.abs(a[i] - b[j]))
  return closest
}

// Whether two numbers really differ. "57st" and "57th" don't, and neither do $21,079 and 21,079.3.
export function areDifferent(one: string, other: string): boolean {
  const [a, b] = [readAmount(one), readAmount(other)]
  if (!a || !b) return false
  return Math.abs(a.value - b.value) > 0.01 * Math.max(Math.abs(a.value), Math.abs(b.value))
}

// "+57.4% (calculated)", or points for two percentages. Empty when the two can't be compared for certain.
export function changeBetween(earlier: string, later: string): string {
  const [a, b] = [readAmount(earlier), readAmount(later)]
  if (!a || !b || a.unit !== b.unit || a.ambiguous !== b.ambiguous) return ''
  const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 1 })}`
  if (a.unit.includes('%')) return `${signed(b.value - a.value)} points (calculated)`
  if (a.value <= 0 || b.value < 0) return ''
  return `${signed((b.value / a.value - 1) * 100)}% (calculated)`
}
