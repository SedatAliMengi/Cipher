import { isRtl } from './paper'
import { optionLetter, questionsOf } from '../src/screens/results/quiz'
import { cardsOf } from '../src/screens/results/flashcards'

// A text file for Anki's File, Import. The deck is a column because Anki makes a missing deck from a column,
// while a "#deck" line only works for a deck that already exists.
const HEADER = ['#separator:Tab', '#html:true', '#notetype:Basic', '#columns:Front\tBack\tDeck\tTags', '#deck column:3', '#tags column:4']

export function ankiFile(mode: 'flashcards' | 'quiz', title: string, data: Record<string, unknown>): string {
  // "::" would make a deck inside a deck
  const deck = title.replace(/\s+/g, ' ').replace(/:{2,}/g, ':').trim() || 'Cipher'
  const notes = mode === 'quiz' ? quizNotes(data) : cardsOf(data).map((c) => ({ ...c, front: html(c.front), back: html(c.back) }))
  const lines = notes.map(({ front, back, topic, quote }) => [front, back + source(quote), deck, tag(topic)].map(field).join('\t'))
  return [...HEADER, ...lines, ''].join('\n')
}

const quizNotes = (data: Record<string, unknown>) =>
  questionsOf(data).map((q) => {
    const option = (n: number) => `${optionLetter(n)}. ${q.options[n]}`
    return {
      ...q,
      front: `${html(q.question)}<br><br>${html(q.options.map((_, n) => option(n)).join('\n'))}`,
      back: `<b>${html(option(q.answer))}</b>${q.explanation ? `<br><br>${html(q.explanation)}` : ''}`,
    }
  })

const source = (quote: string) => (quote ? `<br><br><small><i>${html(quote)}</i></small>` : '')

function html(value: string): string {
  const safe = value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\t/g, ' ').replace(/\r?\n|\r/g, '<br>')
  return isRtl(value) ? `<span dir="rtl">${safe}</span>` : safe
}

// Tags are separated by spaces, so a topic's words are joined
const tag = (topic: string) => topic.replace(/"/g, '').trim().replace(/:{2,}/g, ':').replace(/\s+/g, '_')

// Always in quotes, so a field that starts with # isn't taken for a comment
const field = (value: string) => `"${value.replace(/"/g, '""')}"`
