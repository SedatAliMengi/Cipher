import { useDeferredValue, useMemo, useState, type ReactNode } from 'react'
import type { Flashcard } from '../../../electron/types'
import { SearchInput } from '../../components/ui'
import { plural } from '../../lib/format'
import { searchable } from '../dataset/search'
import type { Deck } from './deck'
import Quote from './Quote'

export default function CardList({ cards, deck, views }: { cards: Flashcard[]; deck: Deck; views: ReactNode }) {
  const [query, setQuery] = useState('')
  const search = useDeferredValue(searchable(query.trim()))
  const left = useMemo(() => new Set(deck.queue), [deck])

  const groups = useMemo(() => {
    const found = cards.map((card, i) => ({ card, i })).filter(({ card }) => [card.front, card.back, card.topic].some((t) => searchable(t).includes(search)))
    return [...new Set(found.map(({ card }) => card.topic))].map((topic) => ({ topic, items: found.filter(({ card }) => card.topic === topic) }))
  }, [cards, search])
  const count = groups.reduce((sum, { items }) => sum + items.length, 0)
  // The first screenful at once, the rest in the background right after
  const drawn = useDeferredValue(Infinity, 30)

  return (
    <section aria-label="All cards">
      <div className="res-tools">
        {views}
        <SearchInput value={query} onChange={setQuery} placeholder="Search the cards" />
      </div>
      <p className="res-count" role="status">
        {search ? `${plural(count, 'card')} found` : plural(count, 'card')}
      </p>
      {groups.map(({ topic, items }) => (
        <section key={topic} className="fc-group">
          {(topic || groups.length > 1) && <h2>{topic || 'Other'}</h2>}
          <ul>
            {items.slice(0, drawn).map(({ card, i }) => (
              <li key={i} className="fc-row">
                <p className="fc-row-front">{card.front}</p>
                <div>
                  <p>{card.back}</p>
                  <Quote quote={card.quote} />
                </div>
                <span className="fc-row-known">{!left.has(i) && 'Known'}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  )
}
