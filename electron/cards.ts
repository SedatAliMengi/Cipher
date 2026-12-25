// Flashcards and quizzes: how many to write, and everything done to them on this computer after Claude has written them
import { createLineFinder, createQuoteFinder, knownNumbers, unknownNumbers } from './evidence'
import { normalizeText } from './formats'
import type { Amount, DocumentMode, Flashcard, Flashcards, Quiz, QuizQuestion } from './types'

export type CardMode = 'flashcards' | 'quiz'
export const isCardMode = (mode: DocumentMode): mode is CardMode => mode === 'flashcards' || mode === 'quiz'

const NOUNS: Record<CardMode, [string, string]> = { flashcards: ['card', 'flashcards'], quiz: ['question', 'quiz questions'] }

// A page or so of text (3,000 characters) gets this many with the normal amount
const PER_PAGE: Record<CardMode, number> = { flashcards: 9, quiz: 5.5 }
const AMOUNT: Record<Amount, number> = { few: 0.5, normal: 1, many: 2 }

// Grows more slowly than the text: about 9 cards for one page, 28 for ten and 104 for a book of 400,000 characters
export function entryCount(mode: CardMode, amount: Amount, chars: number): number {
  const pages = chars / 3000
  return Math.max(2, Math.round(PER_PAGE[mode] * AMOUNT[amount] * pages ** (pages < 1 ? 0.42 : 0.5)))
}

// One flashcard and one quiz question in English, each with its quote
export const ENTRY_TOKENS: Record<CardMode, number> = { flashcards: 120, quiz: 210 }
// Newer models count the same text as more tokens and think first, which has to fit in the reply as well
const REPLY_FACTOR = 2.6
// Well below the most a reply may hold (MAX_REPLY_TOKENS in claude.ts), because one that is cut off is paid for twice
const PART_REPLY_TOKENS = 20_000

// How many parts a document needs so that the entries of each fit in one reply
export function cardParts(mode: CardMode, amount: Amount, chars: number, charsPerToken: number): number {
  return Math.ceil((entryCount(mode, amount, chars) * ENTRY_TOKENS[mode] * (4 / charsPerToken) * REPLY_FACTOR) / PART_REPLY_TOKENS)
}

// About 4 in English and 2.5 in Turkish: accented letters, other alphabets and digits take more tokens
export function charsPerToken(text: string): number {
  const start = text.slice(0, 20_000)
  if (!start) return 4
  const share = (pattern: RegExp) => (start.match(pattern)?.length ?? 0) / start.length
  return Math.max(1.5, 4 - 13 * share(/(?![A-Za-z])\p{L}/gu) - 3 * share(/\d/g))
}

// What each request asks for. Later parts are told which topics exist, so the whole set shares a few.
export function entryRequest(mode: CardMode, count: number, topics: string[]): string {
  return [
    `Write ${count} ${NOUNS[mode][1]}, or fewer when the text doesn't hold that many things worth knowing. Never more.`,
    topics.length ? `Topics already used for earlier parts: ${topics.join(', ')}. Use one of these wherever it fits, and add a new topic only for something none of them covers.` : '',
  ]
    .filter(Boolean)
    .join(' ')
}

// What Claude returns. The right and wrong options come apart, so their order can be decided here.
type RawCard = { quote: string; front: string; back: string; topic: string }
type RawQuestion = { quote: string; kind: 'choice' | 'true statement' | 'false statement'; question: string; correct: string; wrong: string[]; explanation: string; topic: string }
type RawResult = { title: string; cards?: RawCard[]; questions?: RawQuestion[]; true_label?: string; false_label?: string }

// `claims` may only hold numbers from the document. Those in `excused` are made up on purpose (a wrong option, a situation to judge),
// and the claims may mention them.
type Candidate = { entry: Flashcard | QuizQuestion; question: string; answer: string; claims: string; excused: string; givesAway?: boolean }

export const topicsOf = (results: object[]): string[] => tidyTopics(results.flatMap((r) => rawEntries(r as RawResult)).map((e) => ({ topic: e.topic }))).topics

// Puts the results of all parts together: only entries the document proves, each thing asked once, at most `max`
export function joinEntries(mode: CardMode, partResults: object[], documentText: string, max: number): { data: Flashcards | Quiz; notes: string[] } {
  const results = partResults as RawResult[]
  const label = (name: 'true_label' | 'false_label', fallback: string) => results.map((r) => r[name]?.trim()).find(Boolean) ?? fallback
  const labels = [label('true_label', 'True'), label('false_label', 'False')]
  const parts = results.map((r) => rawEntries(r).map((raw) => ('front' in raw ? flashcard(raw) : quizQuestion(raw, labels))))

  // Every part starts with what matters most, so taking turns puts the most important of the whole document first
  const written = parts.flatMap((entries) => entries.map((candidate, i) => ({ candidate, place: (i + 0.5) / entries.length }))).sort((a, b) => a.place - b.place)
  const complete = written.flatMap(({ candidate }) => candidate ?? [])
  const usable = complete.filter((candidate) => !candidate.givesAway)
  const isFound = createQuoteFinder(documentText)
  const isLine = createLineFinder(documentText)
  const known = knownNumbers(documentText)
  const proven = usable.filter(({ entry, claims, excused }) => {
    const allowed = knownNumbers(excused)
    return (isFound(entry.quote) || isLine(entry.quote)) && unknownNumbers(claims, known).every((n) => allowed.has(n))
  })

  const [one, many] = NOUNS[mode]
  if (!written.length) throw new Error(`Claude found nothing in this document to write ${many} about.`)
  if (!proven.length) throw new Error(`None of the ${many} could be checked against the document, so there is nothing to show. Try again.`)

  const notes: string[] = []
  const leftOut = (n: number, whyOne: string, whyMany: string) => n && notes.push(`${n} ${one}${n === 1 ? ' was' : 's were'} left out, because ${n === 1 ? whyOne : whyMany}.`)
  leftOut(usable.length - proven.length, "its quote or a number in it isn't in the document", "their quotes or numbers in them aren't in the document")
  leftOut(written.length - complete.length, 'it was incomplete', 'they were incomplete')
  leftOut(complete.length - usable.length, 'it gave away its own answer', 'they gave away their own answers')

  const { entries } = tidyTopics(withoutRepeats(proven).slice(0, max).map((c) => c.entry))
  const title = results.map((r) => r.title.trim()).find(Boolean) ?? ''
  return { data: mode === 'quiz' ? { title, questions: entries as QuizQuestion[] } : { title, cards: entries as Flashcard[] }, notes }
}

const rawEntries = (result: RawResult): (RawCard | RawQuestion)[] => result.cards ?? result.questions ?? []

function flashcard(raw: RawCard): Candidate | null {
  const [front, back] = [raw.front.trim(), raw.back.trim()]
  if (!front || !back || sameText(front) === sameText(back)) return null
  return { entry: { front, back, topic: raw.topic, quote: raw.quote.trim() }, question: front, answer: back, claims: `${front}\n${back}`, excused: '', givesAway: givesAway(front, back) }
}

function quizQuestion(raw: RawQuestion, labels: string[]): Candidate | null {
  const question = raw.question.trim()
  if (!question) return null
  const explanation = raw.explanation.trim()
  const shared = { question, explanation, topic: raw.topic, quote: raw.quote.trim() }

  if (raw.kind !== 'choice') {
    const answer = raw.kind === 'true statement' ? 0 : 1
    // The number in a false statement may be exactly what is wrong with it
    const claims = answer === 0 ? `${question}\n${explanation}` : explanation
    return { entry: { ...shared, options: labels, answer }, question, answer: labels[answer], claims, excused: answer === 0 ? '' : question }
  }

  const correct = raw.correct.trim()
  const wrong = raw.wrong.map((option) => option.trim()).slice(0, 3)
  if (!correct || wrong.length < 3 || wrong.includes('') || new Set([correct, ...wrong].map(sameText)).size < 4) return null
  const options = shuffled([correct, ...wrong], question)
  return {
    entry: { ...shared, options, answer: options.indexOf(correct) },
    question,
    answer: correct,
    claims: `${correct}\n${explanation}`,
    excused: [question, ...wrong].join('\n'),
    givesAway: givesAway(question, correct) && !wrong.some((option) => givesAway(question, option)),
  }
}

// "Which arsenic test did James Marsh publish?" - "The Marsh test". Short words say little, and one word alone may just be the subject.
// An answer that stands in the question as it is was offered there: "Is red or dark blue noticed first?"
function givesAway(question: string, answer: string): boolean {
  const words = (text: string) => (normalizeText(text).match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => word.length > 3 || /\d/.test(word))
  const asked = new Set(words(question))
  const said = words(answer)
  return said.length > 1 && said.every((word) => asked.has(word)) && !normalizeText(question).includes(normalizeText(answer))
}

// Signs matter ("5%" and "-5%" are different answers), so only spacing and case are ignored
const sameText = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase()

// The same question always gets the same order
function shuffled(options: string[], seed: string): string[] {
  let state = 2166136261
  for (const char of seed) state = Math.imul(state ^ (char.codePointAt(0) as number), 16777619)
  const result = [...options]
  for (let i = result.length - 1; i > 0; i--) {
    state = Math.imul(state ^ (state >>> 15), 2246822507) + 0x9e3779b9
    const j = ((state ^ (state >>> 13)) >>> 0) % (i + 1)
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

// The first one stays, which is the more important one
function withoutRepeats(candidates: Candidate[]): Candidate[] {
  const ending = /[\s.!?:;,]+$/
  const kept: { candidate: Candidate; key: string; words: Set<string>; symbols: string; answer: string }[] = []
  for (const candidate of candidates) {
    const key = sameText(candidate.question).replace(ending, '')
    const words = new Set(normalizeText(key).split(' '))
    const next = { candidate, key, words, symbols: symbolsOf(key), answer: sameText(candidate.answer).replace(ending, '') }
    const isRepeat = (other: typeof next) => next.key === other.key || (next.answer === other.answer && next.symbols === other.symbols && alike(next.words, other.words))
    if (!kept.some(isRepeat)) kept.push(next)
  }
  return kept.map((k) => k.candidate)
}

// What tells "&&" from "||" and "C" from "C++"
const symbolsOf = (text: string) => text.replace(/[\p{L}\p{M}\p{N}\s.,;:!?'"‘’“”()-]/gu, '')

// Nearly the same words, and the same numbers: "in 2023" and "in 2024" ask two things
function alike(a: Set<string>, b: Set<string>): boolean {
  const shared = [...a].filter((word) => b.has(word)).length
  const different = [...a, ...b].filter((word) => !(a.has(word) && b.has(word)))
  return shared / (shared + different.length) >= 0.8 && !different.some((word) => /\d/.test(word))
}

// One spelling for every topic: the one used most
function tidyTopics<T extends { topic: string }>(entries: T[]): { entries: T[]; topics: string[] } {
  const spellings = new Map<string, Map<string, number>>()
  const clean = (topic: string) => topic.replace(/\s+/g, ' ').replace(/[\s.:;,]+$/, '').trim()
  const keyOf = (topic: string) => clean(topic).toLowerCase()
  for (const { topic } of entries) {
    const counts = spellings.get(keyOf(topic)) ?? new Map<string, number>()
    spellings.set(keyOf(topic), counts.set(clean(topic), (counts.get(clean(topic)) ?? 0) + 1))
  }
  const best = new Map([...spellings].map(([key, counts]) => [key, [...counts].sort((a, b) => b[1] - a[1])[0][0]]))
  return { entries: entries.map((e) => ({ ...e, topic: best.get(keyOf(e.topic)) as string })), topics: [...best.values()].filter(Boolean) }
}
