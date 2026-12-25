import { useEffect, useRef, useState } from 'react'
import type { Dataset } from './doc'

type Bar = { label: string; value: string; number: number; unit: string }

// "Jan: $4.2M" -> label, number and unit. Anything ambiguous (ranges, "4,2", two numbers) returns null and is listed as text.
function parseValue(entry: string): Bar | null {
  const at = entry.lastIndexOf(': ')
  if (at < 1) return null
  const value = entry.slice(at + 2).trim()
  const match = value.match(/^([-−+]?)\s*([^\d\-−+]*?)\s*([-−+]?)\s*(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(\D*)$/)
  if (!match) return null
  const [, before, prefix, after, digits, suffix] = match
  const negative = [before, after].some((sign) => sign === '-' || sign === '−')
  const number = Number(digits.replace(/,/g, '')) * (negative ? -1 : 1)
  return { label: entry.slice(0, at), value, number, unit: `${prefix.trim()}|${suffix.trim()}` }
}

function parseSet(values: string[]): Bar[] | null {
  if (values.length < 2) return null
  const bars = values.map(parseValue)
  return bars.every((bar) => bar && bar.unit === bars[0]?.unit) ? (bars as Bar[]) : null
}

// The bars are drawn once, when the chart first comes into view
function useSeen() {
  const ref = useRef<HTMLTableElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    if (!ref.current) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        setSeen(true)
        observer.disconnect()
      },
      { rootMargin: '0px 0px -80px' }
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])
  return { ref, seen }
}

// Later bars wait a little, but a long chart is still drawn in a moment
const delay = (index: number) => `${Math.min(index * 28, 280)}ms`

function BarChart({ label, bars }: { label: string; bars: Bar[] }) {
  const min = Math.min(0, ...bars.map((b) => b.number))
  const range = Math.max(0, ...bars.map((b) => b.number)) - min || 1
  const percent = (n: number) => `${(n / range) * 100}%`
  const { ref, seen } = useSeen()
  return (
    <table ref={ref} className="res-chart" data-seen={seen || undefined}>
      <caption>{label}</caption>
      <tbody>
        {bars.map((bar, i) => (
          <tr key={i}>
            <th scope="row">{bar.label}</th>
            <td className="res-track" aria-hidden="true">
              <div>
                <span className="res-bar-fill" data-negative={bar.number < 0 || undefined} style={{ left: percent(Math.min(bar.number, 0) - min), width: percent(Math.abs(bar.number)), transitionDelay: delay(i) }} />
                {min < 0 && <span className="res-zero" style={{ left: percent(-min) }} />}
              </div>
            </td>
            <td className="res-bar-value">{bar.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export default function Chart({ set }: { set: Dataset }) {
  const bars = parseSet(set.values)
  if (bars) return <BarChart label={set.label} bars={bars} />
  return (
    <div>
      <h3 className="res-set-title">{set.label}</h3>
      <ul className="res-columns">
        {set.values.map((value, i) => (
          <li key={i}>{value}</li>
        ))}
      </ul>
    </div>
  )
}
