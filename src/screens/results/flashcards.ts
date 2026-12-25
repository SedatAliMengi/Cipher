import type { Flashcard } from '../../../electron/types'
import { doc, rows, text } from './doc'

export const cardsOf = (data: Record<string, unknown>): Flashcard[] =>
  rows(data.cards)
    .map((c) => ({ front: text(c.front), back: text(c.back), topic: text(c.topic), quote: text(c.quote) }))
    .filter((c) => c.front && c.back)

// For downloads and "Copy text": the cards as a list to read, under their topics
export function flashcards(data: Record<string, unknown>) {
  const cards = cardsOf(data)
  const topics = [...new Set(cards.map((c) => c.topic))]
  return doc(
    { title: text(data.title) },
    topics.map((topic) => [topic || 'Cards', { type: 'glossary', items: cards.filter((c) => c.topic === topic).map((c) => ({ term: c.front, definition: c.back })) }])
  )
}
