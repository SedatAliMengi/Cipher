import { useDeferredValue, useMemo, useRef, useState } from 'react'
import type { Chunk, Conversation } from '../../../electron/formats'
import { SearchInput } from '../../components/ui'
import { plural } from '../../lib/format'
import Passage from './Passage'
import { searchable } from './search'
import { useKeys } from './useKeys'
import VirtualList from './VirtualList'

type Props = { kind: 'conversations'; items: Conversation[] } | { kind: 'chunks'; items: Chunk[] }

const NONE: never[] = []
const titleOf = (item: Conversation | Chunk) => ('messages' in item ? item.messages[0].content : item.text.slice(0, 160))
const textOf = (item: Conversation | Chunk) => ('messages' in item ? item.messages.map((m) => m.content).join('\n') : `${item.context}\n${item.text}`)

// Conversations and search chunks: the same two panes as the pairs, but only for reading
export default function ReadingView({ kind, items }: Props) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)
  const searchBox = useRef<HTMLDivElement>(null)
  const noun = kind === 'chunks' ? 'chunk' : 'conversation'

  const search = searchable(useDeferredValue(query).trim())
  const indexed = useMemo(() => (items as (Conversation | Chunk)[]).map((item) => ({ item, words: searchable(textOf(item)) })), [items])
  const shown = useMemo(() => indexed.filter(({ words }) => words.includes(search)).map(({ item }) => item), [indexed, search])
  const several = useMemo(() => new Set(items.map((item) => item.source)).size > 1, [items])
  const index = Math.min(selected, shown.length - 1)
  const current = shown[index]

  const next = () => setSelected(Math.min(index + 1, shown.length - 1))
  const previous = () => setSelected(Math.max(index - 1, 0))
  useKeys({ j: next, ArrowDown: next, k: previous, ArrowUp: previous, '/': () => searchBox.current?.querySelector('input')?.focus() })

  return (
    <div className="ds-panes">
      <section className="ds-side" aria-label={kind === 'chunks' ? 'Search chunks' : 'Conversations'}>
        <div className="ds-filters">
          <div
            ref={searchBox}
            onKeyDown={(e) => {
              if (e.key !== 'Escape' && e.key !== 'Enter') return
              if (e.key === 'Escape') setQuery('')
              e.preventDefault()
              ;(e.target as HTMLElement).blur()
            }}
          >
            <SearchInput
              value={query}
              onChange={(value) => {
                setQuery(value)
                setSelected(0)
              }}
              placeholder={`Search ${noun}s`}
            />
          </div>
        </div>
        <div className="ds-count">
          <span role="status">{shown.length === items.length ? plural(items.length, noun) : `${shown.length.toLocaleString('en-US')} of ${plural(items.length, noun)}`}</span>
        </div>
        {current ? (
          <VirtualList label={`${noun}s`} count={shown.length} rowHeight={80} current={index}>
            {(i, tabStop) => (
              <div className="ds-row ds-row-plain" data-current={i === index || undefined}>
                <button type="button" tabIndex={tabStop ? 0 : -1} aria-current={i === index} onClick={() => setSelected(i)}>
                  <span className="ds-row-question">{titleOf(shown[i])}</span>
                  <span className="ds-row-meta">
                    {several && <span className="ds-row-source">{shown[i].source}</span>}
                    <span>Chunk {shown[i].chunk}</span>
                  </span>
                </button>
              </div>
            )}
          </VirtualList>
        ) : (
          <p className="ds-none">No {noun}s match this search.</p>
        )}
      </section>

      {current && 'messages' in current && (
        <article className="ds-reading" key={index} tabIndex={0} aria-label="Conversation" data-scrolls>
          <ol className="ds-talk">
            {current.messages.map((message, i) => (
              <li key={i} className={`ds-talk-${message.role}`}>
                <h3>{message.role === 'user' ? 'Person' : 'Assistant'}</h3>
                <p>{message.content}</p>
              </li>
            ))}
          </ol>
        </article>
      )}
      {current && !('messages' in current) && (
        <div className="ds-reading-chunk">
          <Passage key={index} source={current.source} chunk={current.chunk} text={current.text} ranges={NONE}>
            {current.context && (
              <div className="ds-context">
                <p>{current.context}</p>
                <p className="ds-extra-hint">Written by Claude and placed before the passage, so a search can tell where it belongs.</p>
              </div>
            )}
          </Passage>
        </div>
      )}
    </div>
  )
}
