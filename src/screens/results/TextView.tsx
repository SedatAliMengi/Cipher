import { createElement, Fragment, memo, startTransition, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { parseMarkdown, type ListItem, type MarkdownPart, type Span } from '../../../electron/markdownParts'
import Outline, { goToHeading, useCurrentHeading, type Heading } from './Outline'
import { cutText, plain, type Slice } from './slices'

const OUTLINE_FROM = 3
// More entries than this are slow to draw and no help in finding anything
const OUTLINE_LIMIT = 200

// The text of a file as a page. Everything goes through React as text, so nothing in a document can become HTML.
export default function TextView({ text }: { text: string }) {
  const ref = useRef<HTMLElement>(null)
  const slices = useMemo(() => cutText(text), [text])
  const outline = useMemo(() => chooseHeadings(slices.flatMap((s) => s.headings)), [slices])
  const current = useCurrentHeading(ref)
  const entry = Math.max(0, lastIndex(outline, ({ index }) => index <= current))

  const jump = (to: number) => {
    const { index } = outline[to]
    const find = () => ref.current?.querySelector<HTMLElement>(`[data-heading="${index}"]`)
    const heading = find()
    if (heading) return goToHeading(heading)
    // Not drawn yet: go to its slice, which draws it, and then to the heading itself
    ref.current?.children[lastIndex(slices, (s) => s.first <= index)]?.scrollIntoView()
    let tries = 20
    const wait = () => {
      const drawn = find()
      if (drawn) goToHeading(drawn)
      else if (tries--) requestAnimationFrame(wait)
    }
    requestAnimationFrame(wait)
  }

  return (
    <div className="res-reading">
      {outline.length >= OUTLINE_FROM && <Outline headings={outline} current={entry} onJump={jump} />}
      <article ref={ref} className="res-doc res-text">
        {slices.map((slice, i) => (
          <SliceView key={i} slice={slice} start={i < 2} />
        ))}
      </article>
    </div>
  )
}

function lastIndex<T>(items: T[], matches: (item: T) => boolean): number {
  let at = items.length - 1
  while (at >= 0 && !matches(items[at])) at--
  return at
}

// As many levels as fit. When the first useful level alone is too much, an even selection of it.
function chooseHeadings(all: Heading[]): (Heading & { index: number })[] {
  const headings = all.map((h, index) => ({ ...h, index }))
  let chosen: typeof headings = []
  for (let level = 1; level <= 6; level++) {
    const found = headings.filter((h) => h.level <= level)
    if (found.length > OUTLINE_LIMIT && chosen.length >= OUTLINE_FROM) break
    chosen = found
  }
  const step = Math.ceil(chosen.length / OUTLINE_LIMIT)
  return chosen.filter((_, i) => i % step === 0)
}

function scrollParent(element: HTMLElement): HTMLElement | null {
  let parent = element.parentElement
  while (parent && !/auto|scroll/.test(getComputedStyle(parent).overflowY)) parent = parent.parentElement
  return parent
}

// Draws its text when it comes near the screen, and holds about the right amount of space until then
const SliceView = memo(function SliceView({ slice, start }: { slice: Slice; start: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(start)
  useEffect(() => {
    if (near || !ref.current) return
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && startTransition(() => setNear(true)), { root: scrollParent(ref.current), rootMargin: '1500px 0px' })
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [near])
  return (
    <div ref={ref} className="res-slice" style={near ? undefined : { height: slice.height }}>
      {near && <Parts slice={slice} />}
    </div>
  )
})

function Parts({ slice }: { slice: Slice }) {
  let heading = 0
  return parseMarkdown(slice.text).map((part, i) => {
    if (part.type !== 'heading') return <Part key={i} part={part} />
    // Headings inside a quote aren't in the outline
    const listed = slice.headings[heading]?.label === plain(part.spans)
    return createElement(
      `h${Math.min(part.level + 1, 6)}`,
      { key: i, tabIndex: -1, 'data-level': part.level, 'data-heading': listed ? slice.first + heading++ : undefined },
      <Spans spans={part.spans} />
    )
  })
}

function Part({ part }: { part: Exclude<MarkdownPart, { type: 'heading' }> }) {
  switch (part.type) {
    case 'paragraph':
      return (
        <p>
          <Spans spans={part.spans} />
        </p>
      )
    case 'quote':
      return (
        <blockquote>
          <Spans spans={part.spans} />
        </blockquote>
      )
    case 'list':
      return (
        <ul>
          {part.items.map((item, i) => (
            <Item key={i} item={item} />
          ))}
        </ul>
      )
    case 'table':
      return (
        <div className="res-text-table" tabIndex={0} role="region" aria-label="Table">
          <table>
            <thead>
              <tr>
                {part.head.map((cell, i) => (
                  <th key={i} scope="col">
                    <Spans spans={cell} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {part.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, n) => (
                    <td key={n}>
                      <Spans spans={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case 'code':
      return <pre>{part.text}</pre>
    case 'rule':
      return <hr />
  }
}

const Item = ({ item }: { item: ListItem }) => (
  <li style={{ '--depth': item.depth } as CSSProperties} data-number={item.number === undefined ? undefined : `${item.number}.`}>
    <Spans spans={item.spans} />
  </li>
)

function Spans({ spans }: { spans: Span[] }) {
  return spans.map(({ text, bold, italic, code, href }, i) => {
    let shown = code ? <code>{text}</code> : <>{text}</>
    if (italic) shown = <em>{shown}</em>
    if (bold) shown = <strong>{shown}</strong>
    // Opens in the browser; the title tells where it goes
    if (href) shown = <a href={href} title={href} target="_blank" rel="noreferrer">{shown}</a>
    return <Fragment key={i}>{shown}</Fragment>
  })
}
