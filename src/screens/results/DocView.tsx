import { useMemo, useRef, useState } from 'react'
import { Button } from '../../components/ui'
import Chart from './Chart'
import { paragraphs, type Block, type Doc } from './doc'
import Outline, { goToHeading, useCurrentHeading } from './Outline'
import Quote from './Quote'

const LEVELS = ['Beginner', 'Intermediate', 'Advanced']
// Long bibliographies start collapsed
const SHOWN_REFERENCES = 15
// Fewer sections than this are quicker to scroll than to choose from
const OUTLINE_FROM = 4

function References({ items }: { items: string[] }) {
  const [all, setAll] = useState(false)
  const long = items.length > SHOWN_REFERENCES + 3
  return (
    <>
      <ul className="res-references">
        {(long && !all ? items.slice(0, SHOWN_REFERENCES) : items).map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
      {long && (
        <Button small aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show fewer references' : `Show all ${items.length} references`}
        </Button>
      )}
    </>
  )
}

function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case 'prose':
      return (
        <div className={['res-prose', block.large && 'res-large', block.aside && 'res-aside'].filter(Boolean).join(' ')}>
          {paragraphs(block.text).map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      )
    case 'list':
      return (
        <ul className={`res-${block.style ?? 'bullets'}`}>
          {block.items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      )
    case 'facts':
      return (
        <ul className="res-ruled">
          {block.items.map((fact, i) => (
            <li key={i}>
              {fact.text}
              <Quote quote={fact.quote} />
            </li>
          ))}
        </ul>
      )
    case 'glossary':
      return (
        <dl className="res-glossary">
          {block.items.map((d, i) => (
            <div key={i}>
              <dt>{d.term}</dt>
              <dd>{d.definition}</dd>
            </div>
          ))}
        </dl>
      )
    case 'details':
      return (
        <dl className="res-details">
          {block.rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )
    case 'references':
      return <References items={block.items} />
    case 'metrics': {
      // Older results have no changes, and many documents don't mention any
      const changes = block.rows.some((m) => m.change)
      return (
        <table className="res-metrics">
          <thead>
            <tr>
              <th scope="col">Metric</th>
              <th scope="col">Value</th>
              {changes && <th scope="col">Change</th>}
              <th scope="col">Context</th>
            </tr>
          </thead>
          <tbody>
            {block.rows.map((m, i) => (
              <tr key={i}>
                <th scope="row">{m.metric}</th>
                <td>{m.value}</td>
                {changes && (
                  <td className="res-change">
                    <Change text={m.change} />
                  </td>
                )}
                <td>{m.context}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )
    }
    case 'datasets':
      return (
        <div className="res-sets">
          {block.sets.map((set, i) => (
            <Chart key={i} set={set} />
          ))}
        </div>
      )
    // Flashcards and quizzes have pages of their own
    case 'quiz':
    case 'answers':
      return null
  }
}

// A change Cipher worked out itself ("+57.4%, 2024 to 2025 (calculated)") shows its number first and the rest small below it
function Change({ text }: { text: string }) {
  const [, number, period] = /^(\S+(?: points)?)(?:, (.+))? \(calculated\)$/.exec(text) ?? []
  if (!number) return text
  return (
    <>
      <b>{number}</b> <small>{period ? `${period}, calculated` : 'calculated'}</small>
    </>
  )
}

function Level({ level }: { level: string }) {
  const step = LEVELS.indexOf(level) + 1
  return (
    <p className="res-level">
      {step > 0 && (
        <span aria-hidden="true">
          {LEVELS.map((name, i) => (
            <i key={name} data-on={i < step || undefined} />
          ))}
        </span>
      )}
      {level} level
    </p>
  )
}

// `runTitle` is already the page's heading, so a result title that only repeats it is left out
export default function DocView({ page, runTitle }: { page: Doc; runTitle: string }) {
  const ref = useRef<HTMLElement>(null)
  const current = useCurrentHeading(ref)
  const headings = useMemo(() => page.sections.map((s) => ({ label: s.heading, level: 1 })), [page])
  const outline = headings.length >= OUTLINE_FROM
  const title = page.title !== runTitle ? page.title : ''

  const jump = (index: number) => {
    const heading = ref.current?.querySelector<HTMLElement>(`[data-heading="${index}"]`)
    if (heading) goToHeading(heading)
  }

  return (
    <div className="res-reading">
      {outline && <Outline headings={headings} current={current} onJump={jump} />}
      <article ref={ref} className="res-doc">
        {(title || page.lead || page.level) && (
          <header className="res-opening">
            {title && <h2>{title}</h2>}
            {page.lead && <p className="res-lead">{page.lead}</p>}
            {page.level && <Level level={page.level} />}
          </header>
        )}
        {page.sections.map(({ heading, block }, i) => (
          <section key={i} className="res-section">
            <h2 data-heading={i} tabIndex={-1}>
              {heading}
            </h2>
            <BlockView block={block} />
          </section>
        ))}
      </article>
    </div>
  )
}
