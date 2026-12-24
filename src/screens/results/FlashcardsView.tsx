import { useState } from 'react'
import type { Flashcard } from '../../../electron/types'
import { Segmented } from '../../components/ui'
import CardList from './CardList'
import { readDeck } from './deck'
import './flashcards.css'
import StudyView from './StudyView'
import { useStored } from './useStored'

type View = 'study' | 'list'

export default function FlashcardsView({ cards, storageKey }: { cards: Flashcard[]; storageKey: string }) {
  const [deck, setDeck] = useStored(`cipher.cards.${storageKey}`, (saved) => readDeck(saved, cards.length))
  const [view, setView] = useState<View>('study')
  const views = (
    <Segmented<View>
      label="View"
      value={view}
      options={[
        { value: 'study', label: 'Study' },
        { value: 'list', label: 'All cards' },
      ]}
      onChange={setView}
    />
  )
  return view === 'study' ? <StudyView cards={cards} deck={deck} setDeck={setDeck} views={views} /> : <CardList cards={cards} deck={deck} views={views} />
}
