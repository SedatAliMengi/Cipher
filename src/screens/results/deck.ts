import { positions } from './useStored'

// `queue` holds the cards not known yet, the next one first. `again` holds every card that ever had to come back.
// `practice` marks a round of only the cards that came back.
export type Deck = { queue: number[]; again: number[]; hidden: string[]; practice?: boolean }

// A card marked Again returns after this many others: soon enough to stick, late enough to have to think
const LATER = 8

const all = (count: number) => Array.from({ length: count }, (_, i) => i)

export function readDeck(saved: unknown, count: number): Deck {
  const { queue, again, hidden, practice } = (saved ?? {}) as Record<string, unknown>
  if (!Array.isArray(queue)) return { queue: all(count), again: [], hidden: [] }
  return { queue: positions(queue, count), again: positions(again, count), hidden: Array.isArray(hidden) ? hidden.filter((t) => typeof t === 'string') : [], practice: practice === true }
}

export function answer(deck: Deck, card: number, known: boolean, isShown: (card: number) => boolean): Deck {
  const queue = deck.queue.filter((i) => i !== card)
  if (known) return { ...deck, queue }
  // Counted in cards of the chosen topics, or it could wait behind hundreds that aren't shown
  const before = queue.filter(isShown)[LATER]
  queue.splice(before === undefined ? queue.length : queue.indexOf(before), 0, card)
  return { ...deck, queue, again: deck.again.includes(card) ? deck.again : [...deck.again, card] }
}

export function shuffle(deck: Deck): Deck {
  const queue = [...deck.queue]
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[queue[i], queue[j]] = [queue[j], queue[i]]
  }
  return { ...deck, queue }
}

// Puts cards back at the front to go through them again
export const restart = (deck: Deck, cards: number[], practice: boolean): Deck => ({
  ...deck,
  practice,
  queue: [...cards, ...deck.queue.filter((i) => !cards.includes(i))],
  again: deck.again.filter((i) => !cards.includes(i)),
})
