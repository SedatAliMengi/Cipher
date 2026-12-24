import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Flashcard } from '../../../electron/types'
import { reducedMotion } from '../../components/motion'
import { Button, Checkbox } from '../../components/ui'
import { plural } from '../../lib/format'
import { useKeys } from '../dataset/useKeys'
import { answer, restart, shuffle, type Deck } from './deck'
import Popover from './Popover'
import Progress from './Progress'
import Quote from './Quote'

type Shown = { card: number; turned: boolean }
// The card just answered, on its way off the table
type Leaving = Shown & { move: number; known: boolean }

const topicName = (topic: string) => topic || 'Other'

// Short texts are set large; long ones get smaller before they have to scroll
function size(text: string) {
  if (text.length <= 70) return 'l'
  return text.length <= 220 ? 'm' : 's'
}

function Face({ card, side, shown }: { card: Flashcard; side: 'front' | 'back'; shown: boolean }) {
  const text = card[side]
  return (
    <div className={`fc-face fc-${side}`} inert={!shown} data-size={size(text)}>
      <p className="fc-topic">{side === 'back' ? 'Answer' : card.topic || 'Question'}</p>
      <div className="fc-text">
        <div>
          <p>{text}</p>
          {side === 'back' && <Quote quote={card.quote} />}
        </div>
      </div>
    </div>
  )
}

// How far a card is turned right now, in degrees
function angleOf(element: HTMLElement): number {
  const { m11, m13 } = new DOMMatrix(getComputedStyle(element).transform)
  const angle = (Math.atan2(-m13, m11) * 180) / Math.PI
  return angle < -90 ? angle + 360 : angle
}

// Only three-dimensional while it turns: a card lying still would have blurred text
function Card({ card, turned, onTurn }: { card: Flashcard; turned: boolean; onTurn: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const shown = useRef(turned)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element || shown.current === turned) return
    shown.current = turned
    if (reducedMotion()) return
    // Turned back halfway, it goes on from where it is
    const from = 'turning' in element.dataset ? angleOf(element) : turned ? 0 : 180
    element.getAnimations().forEach((animation) => animation.cancel())
    element.dataset.turning = ''
    const turn = element.animate([{ transform: `rotateY(${from}deg)` }, { transform: `rotateY(${turned ? 180 : 0}deg)` }], {
      duration: 340,
      easing: getComputedStyle(element).getPropertyValue('--ease-spring'),
    })
    turn.onfinish = () => delete element.dataset.turning
  }, [turned])

  return (
    <div
      ref={ref}
      className="fc-card"
      onClick={(e) => {
        // Selecting words to copy, or opening the quote, shouldn't turn the card
        if (!(e.target as Element).closest('details') && getSelection()?.isCollapsed) onTurn()
      }}
    >
      <Face card={card} side="front" shown={!turned} />
      <Face card={card} side="back" shown={turned} />
    </div>
  )
}

export default function StudyView({ cards, deck, setDeck, views }: { cards: Flashcard[]; deck: Deck; setDeck: (deck: Deck) => void; views: ReactNode }) {
  const [turned, setTurned] = useState(false)
  // Counts answers, so the same card coming straight back is a new card on the table
  const [move, setMove] = useState(0)
  const [leaving, setLeaving] = useState<Leaving | null>(null)
  const [undo, setUndo] = useState<Deck | null>(null)
  const table = useRef<HTMLDivElement>(null)
  const buttons = useRef<HTMLDivElement>(null)

  const topics = [...new Set(cards.map((c) => c.topic))]
  // A damaged choice that hides every topic would leave nothing to study
  const hidden = topics.every((t) => deck.hidden.includes(t)) ? [] : deck.hidden.filter((t) => topics.includes(t))
  const isShown = (i: number) => !hidden.includes(cards[i].topic)
  const chosen = cards.map((_, i) => i).filter(isShown)
  const left = deck.queue.filter(isShown)
  const known = chosen.length - left.length
  const returned = deck.again.filter(isShown)
  const card = left[0] as number | undefined

  // In a small window the card can start half below the edge
  const bringIntoView = () => buttons.current?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'instant' : 'smooth' })

  // Puts another card on the table; `gone` is where the last one went
  const deal = (next: Deck, gone: Leaving | null) => {
    bringIntoView()
    setDeck(next)
    setLeaving(gone)
    setMove(move + 1)
    setTurned(false)
    // From any button on the page back to the table, so Space turns the next card
    if (document.activeElement?.closest('.res-page') && !document.activeElement.closest('[popover]')) table.current?.focus({ preventScroll: true })
  }
  const sort = (isKnown: boolean) => {
    if (card === undefined) return
    setUndo(deck)
    deal(answer(deck, card, isKnown, isShown), { card, turned, move, known: isKnown })
  }
  const change = (next: Deck) => {
    setUndo(null)
    deal(next, null)
  }
  const turn = () => {
    bringIntoView()
    setTurned(!turned)
  }
  const scroll = (by: number) => table.current?.querySelector('.fc-slot:not([data-gone]) .fc-face:not([inert]) .fc-text')?.scrollBy({ top: by })

  useKeys(
    card === undefined
      ? {}
      : {
          ' ': turn,
          Enter: turn,
          '1': () => sort(false),
          ArrowLeft: () => sort(false),
          '2': () => sort(true),
          ArrowRight: () => sort(true),
          ArrowDown: () => scroll(60),
          ArrowUp: () => scroll(-60),
        }
  )

  const slot = ({ card: i, turned: isTurned }: Shown, id: number, gone?: Leaving) => (
    <div key={id} className="fc-slot" data-gone={gone && (gone.known ? 'known' : 'again')} inert={!!gone} onAnimationEnd={(e) => gone && e.target === e.currentTarget && setLeaving(null)}>
      <Card card={cards[i]} turned={isTurned} onTurn={turn} />
    </div>
  )

  return (
    // Clicking a button leaves the focus where it was, so Space keeps turning cards afterwards
    <section aria-label="Study" onMouseDown={(e) => (e.target as Element).closest('button') && e.preventDefault()}>
      <div className="res-tools">
        {views}
        <div>
          {undo && (
            <Button variant="quiet" onClick={() => change(undo)}>
              Undo
            </Button>
          )}
          {left.length > 1 && (
            <Button variant="quiet" onClick={() => change(shuffle(deck))}>
              Shuffle
            </Button>
          )}
          {topics.length > 1 && (
            <Popover label={hidden.length ? `Topics (${topics.length - hidden.length} of ${topics.length})` : 'Topics'}>
              <div className="fc-topics">
                {topics.map((topic) => {
                  const on = !hidden.includes(topic)
                  return (
                    <Checkbox
                      key={topic}
                      checked={on}
                      // One topic always stays
                      disabled={on && hidden.length === topics.length - 1}
                      hint={plural(cards.filter((c) => c.topic === topic).length, 'card')}
                      onChange={() => change({ ...deck, hidden: on ? [...hidden, topic] : hidden.filter((t) => t !== topic) })}
                    >
                      {topicName(topic)}
                    </Checkbox>
                  )
                })}
              </div>
            </Popover>
          )}
        </div>
      </div>

      <Progress label="Cards known" done={known} count={chosen.length}>
        {known} of {chosen.length} known
      </Progress>

      <div ref={table} className="fc-table" tabIndex={-1}>
        {/* The rest of the deck shows as an edge under the card */}
        {left.length > 2 && <div className="fc-under fc-under-2" />}
        {left.length > 1 && <div className="fc-under" />}
        {leaving && slot(leaving, leaving.move, leaving)}
        {card === undefined ? (
          <div key="done" className="fc-done">
            <h2>
              <span className="res-marked">{chosen.length === 1 ? 'You know this card' : `You know all ${chosen.length} cards`}</span>
            </h2>
            <p>{finish(returned.length, chosen.length, hidden.length > 0, !!deck.practice)}</p>
            <div>
              {returned.length > 0 && returned.length < chosen.length && (
                <Button variant="primary" onClick={() => change(restart(deck, returned, true))}>
                  {returned.length === 1 ? 'Practise the one that came back' : `Practise the ${returned.length} that came back`}
                </Button>
              )}
              <Button onClick={() => change(restart(deck, chosen, false))}>Start over</Button>
            </div>
          </div>
        ) : (
          slot({ card, turned }, move)
        )}
      </div>

      {card !== undefined && (
        <>
          <div ref={buttons} className="fc-answers">
            <Button onClick={() => sort(false)}>
              <kbd>1</kbd>
              Again
            </Button>
            <Button className="fc-turn" onClick={turn}>
              {turned ? 'Show question' : 'Show answer'}
              <kbd>Space</kbd>
            </Button>
            <Button onClick={() => sort(true)}>
              Knew it
              <kbd>2</kbd>
            </Button>
          </div>
          <p className="visually-hidden" role="status">
            {turned ? `Answer: ${cards[card].back}` : `Question: ${cards[card].front}`}
          </p>
        </>
      )}
    </section>
  )
}

function finish(returned: number, count: number, someHidden: boolean, practice: boolean) {
  const how = !returned ? (practice ? 'The ones that came back are done too.' : count === 1 ? 'Known the first time.' : 'Every one the first time.') : count === 1 ? 'It had to come back at least once.' : `${plural(returned, 'card')} had to come back at least once.`
  return someHidden ? `${how} There are more cards in the topics you left out.` : how
}
