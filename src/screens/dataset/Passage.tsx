import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { Range } from './quote'

type Block = { start: number; text: string; keepLines: boolean; heading: boolean }

// Blank lines separate paragraphs. PDF text also breaks inside sentences, and those lines should flow;
// short lines are tables, lists or slides, and must stay as they are.
function blocks(text: string): Block[] {
  const found: Block[] = []
  for (const match of text.matchAll(/\S[\s\S]*?(?=\n\s*\n|\s*$)/g)) {
    const lines = match[0].split('\n')
    found.push({ start: match.index, text: match[0], keepLines: lines.length > 1 && match[0].length / lines.length < 55, heading: false })
  }
  // One short line without an end mark, right above a longer paragraph
  found.forEach((block, i) => {
    block.heading = /^\p{Lu}[^\n]{2,79}$/u.test(block.text) && !/[.!?:;,\]]$/.test(block.text) && (found[i + 1]?.text.length ?? 0) > 100
  })
  return found
}

type Props = { heading?: string; source: string; chunk: number; text: string; ranges: Range[]; children?: ReactNode }

// The source text with the quote marked. Opens scrolled to the mark; `children` stay above the text.
export default function Passage({ heading, source, chunk, text, ranges, children }: Props) {
  const scroller = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const box = scroller.current!
    const showMark = () => {
      const mark = box.querySelector('mark')
      // A third of the way down, so the sentences before it are readable too
      const top = mark ? mark.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop : 0
      box.scrollTop = Math.max(0, top - box.clientHeight / 3)
    }
    showMark()
    // Another width wraps the text differently, which would leave the mark somewhere out of view
    const observer = new ResizeObserver(showMark)
    observer.observe(box)
    return () => observer.disconnect()
  }, [text, ranges])

  return (
    <section className="ds-passage" aria-label="Source text">
      {/* Stays in view, so it's always clear which document is being read */}
      <div className="ds-passage-head">
        {heading && <h3>{heading}</h3>}
        <p className="ds-passage-from">
          <span title={source}>{source}</span>
          <span>part {chunk}</span>
        </p>
        {children}
      </div>
      <div className="ds-passage-text" ref={scroller} tabIndex={0} role="region" aria-label="Text" data-scrolls>
        {blocks(text).map((block) => (
          <p key={block.start} className={block.heading ? 'ds-passage-title' : block.keepLines ? 'ds-keep-lines' : undefined}>
            {marked(block, ranges)}
          </p>
        ))}
      </div>
    </section>
  )
}

function marked({ start, text }: Block, ranges: Range[]): ReactNode[] {
  const parts: ReactNode[] = []
  let done = 0
  for (const range of ranges) {
    const from = Math.max(range.start - start, done)
    const to = Math.min(range.end - start, text.length)
    if (from >= to) continue
    parts.push(...quieted(text.slice(done, from), done), <mark key={from}>{quieted(text.slice(from, to), from)}</mark>)
    done = to
  }
  parts.push(...quieted(text.slice(done), done))
  return parts
}

// Source numbers like [12] step back, so the sentence is easier to read
function quieted(text: string, offset: number): ReactNode[] {
  return text.split(/((?:\[\d{1,3}\])+)/).map((part, i) => (i % 2 ? <sup key={`${offset}.${i}`}>{part}</sup> : part))
}
