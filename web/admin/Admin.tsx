import { useDeferredValue, useMemo, useState, type CSSProperties } from 'react'
import { Button, Notice, ProgressBar, Segmented, useToast } from '../../src/components/ui'
import { modeInk, modeLabel, plural } from '../../src/lib/format'
import { changeSite, closedReason, REPORT_KINDS, spentThisMonth, useSite, type Report, type SiteEvent } from '../demo/site'
import { exampleEvents, exampleReports, statsOf } from './stats'
import './admin.css'

const DATE = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
const TIME = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long' })
const money = (usd: number) => `$${usd.toFixed(2)}`

const PAGE_NAMES: Record<string, string> = {
  '/': 'Start page',
  '/new': 'New',
  '/result': 'A result',
  '/library': 'Library',
  '/usage': 'Usage',
  '/settings': 'Settings',
  '/plans': 'Plans',
  '/signin': 'Sign in',
  '/privacy': 'Privacy',
  '/cookies': 'Cookies',
  '/terms': 'Terms',
}
const pageName = (page: string) => PAGE_NAMES[page] ?? 'A page that doesn’t exist'

const RANGES = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
] as const
const SHOWN = [
  { value: 'real', label: 'Real' },
  { value: 'example', label: 'Example' },
] as const

// Only for the owner. On the real site the server has to check that; hiding the link is not enough.
export default function Admin() {
  const site = useSite()
  const [range, setRange] = useState<'7' | '30'>('30')
  const [shown, setShown] = useState<'real' | 'example'>('real')
  const example = shown === 'example'
  const events = useDeferredValue(useMemo(() => (example ? exampleEvents() : site.events), [example, site.events]))
  const reports = useMemo(() => (example ? exampleReports() : site.reports), [example, site.reports])
  const stats = useMemo(() => statsOf(events, Number(range)), [events, range])

  return (
    <div className="page adm">
      <div className="page-head">
        <div>
          <h1 className="page-title">Admin</h1>
          <p className="page-lead">{example ? 'Made-up numbers, to show how this looks with visitors.' : 'What happens in this browser, updated by itself. Real visitors show up here once Cipher is online.'}</p>
        </div>
        <div className="adm-filters">
          <Segmented label="Days" value={range} options={[...RANGES]} onChange={setRange} />
          <Segmented label="Numbers" value={shown} options={[...SHOWN]} onChange={setShown} />
        </div>
      </div>

      <dl className="adm-numbers">
        <Figure name="Page views" value={stats.views} />
        <Figure name="People signed in" value={stats.people} />
        <Figure name="Came back another day" value={stats.cameBack} note={stats.people ? `${percent(stats.cameBack, stats.people)} of people` : undefined} />
        <Figure name="Results made" value={stats.results} note={stats.failed ? `${stats.failed} more failed` : undefined} />
        <Figure name="Found useful" value={stats.rated ? percent(stats.good, stats.rated) : 'None yet'} note={stats.rated ? `of ${plural(stats.rated, 'answer')}` : undefined} />
      </dl>

      <div className="adm-pair">
        <Days title="Page views" one="view" days={stats.days.map((d) => ({ start: d.start, count: d.views }))} />
        <Days title="Results" one="result" days={stats.days.map((d) => ({ start: d.start, count: d.results }))} />
      </div>
      <details className="adm-table">
        <summary>Show every day as a table</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Views</th>
              <th scope="col">People</th>
              <th scope="col">Results</th>
            </tr>
          </thead>
          <tbody>
            {[...stats.days].reverse().map((d) => (
              <tr key={d.start}>
                <th scope="row">{DATE.format(d.start)}</th>
                <td>{d.views}</td>
                <td>{d.people}</td>
                <td>{d.results}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>

      <div className="adm-pair adm-rule">
        <Bars title="What people make" empty="Nothing made yet." rows={stats.kinds.map(([mode, count]) => ({ key: mode, label: modeLabel(mode), count, ink: modeInk(mode) }))} />
        <Bars title="Pages they open" empty="No views yet." rows={stats.pages.slice(0, 7).map(([page, count]) => ({ key: page, label: pageName(page), count }))} />
      </div>

      <div className="adm-pair adm-rule">
        <Spending events={events} average={stats.results ? stats.costUsd / stats.results : 0} />
        <Controls />
      </div>

      <div className="adm-pair adm-rule">
        <Reports reports={reports} example={example} />
        <Latest events={events} />
      </div>

      {!example && site.events.length > 0 && <ClearNumbers />}
    </div>
  )
}

const percent = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`

const Figure = ({ name, value, note }: { name: string; value: number | string; note?: string }) => (
  <div>
    <dt>{name}</dt>
    <dd>
      <strong>{typeof value === 'number' ? value.toLocaleString('en-US') : value}</strong>
      {note && <span>{note}</span>}
    </dd>
  </div>
)

// One bar a day. The line above the bars names the day under the pointer, and the whole period otherwise.
function Days({ title, one, days }: { title: string; one: string; days: { start: number; count: number }[] }) {
  const [at, setAt] = useState<number | null>(null)
  const top = Math.max(...days.map((d) => d.count), 1)
  const total = days.reduce((sum, d) => sum + d.count, 0)
  const day = days.find((d) => d.start === at)
  const last = days.length - 1
  return (
    <section>
      <h2>{title}</h2>
      <p className="adm-read">{day ? `${DATE.format(day.start)}: ${plural(day.count, one)}` : `${plural(total, one)} in ${days.length} days`}</p>
      <div className="adm-plot" role="img" aria-label={`${title}, ${plural(total, one)} in ${days.length} days. The table below has every day.`} onPointerLeave={() => setAt(null)}>
        <span className="adm-top">{top}</span>
        <div className="adm-days">
          {days.map((d, i) => (
            <span key={d.start} className="adm-day" data-today={i === last || undefined} data-on={d.start === at || undefined} onPointerEnter={() => setAt(d.start)} onPointerDown={() => setAt(d.start)}>
              <span style={{ height: `${(d.count / top) * 100}%` }} />
            </span>
          ))}
        </div>
      </div>
      <p className="adm-ends">
        <span>{DATE.format(days[0].start)}</span>
        <span>Today</span>
      </p>
    </section>
  )
}

function Bars({ title, empty, rows }: { title: string; empty: string; rows: { key: string; label: string; count: number; ink?: string }[] }) {
  const top = Math.max(...rows.map((r) => r.count), 1)
  return (
    <section>
      <h2>{title}</h2>
      {rows.length ? (
        <ul className="adm-bars">
          {rows.map((r) => (
            <li key={r.key}>
              <span>{r.label}</span>
              <span className="adm-bar">
                <span style={{ width: `${(r.count / top) * 100}%`, '--ink': r.ink } as CSSProperties} />
              </span>
              <strong>{r.count}</strong>
            </li>
          ))}
        </ul>
      ) : (
        <p className="adm-empty">{empty}</p>
      )}
    </section>
  )
}

function Spending({ events, average }: { events: SiteEvent[]; average: number }) {
  const { capUsd } = useSite()
  const spent = spentThisMonth(events)
  return (
    <section>
      <h2>Claude in {MONTH.format(Date.now())}</h2>
      <p className="adm-money">
        <strong>{money(spent)}</strong> of {money(capUsd)}
      </p>
      <ProgressBar done={spent} total={capUsd} label="Budget used this month" />
      <p className="adm-note">
        {average ? `About ${(average * 100).toFixed(1)} cents for each result. ` : ''}
        {spent >= capUsd ? 'The budget is used up, so new results are paused.' : `${money(capUsd - spent)} left. When it runs out, new results pause by themselves.`}
      </p>
    </section>
  )
}

function Controls() {
  const site = useSite()
  const toast = useToast()
  const closed = closedReason(site)
  const pause = (paused: boolean) => {
    changeSite({ paused })
    toast(paused ? 'New results are paused' : 'New results are on again')
  }
  return (
    <section>
      <h2>Controls</h2>
      <div className="adm-controls">
        {closed ? <Notice>{site.paused ? 'New results are paused.' : 'The budget is used up.'} Visitors see: “{closed}”</Notice> : <p className="adm-note">Everyone can make new results.</p>}
        <Button variant={site.paused ? 'primary' : undefined} onClick={() => pause(!site.paused)}>
          {site.paused ? 'Turn new results on' : 'Pause new results'}
        </Button>
        <NumberField label="Free results a day for each person" value={site.perDay} most={100} step={1} onSave={(perDay) => changeSite({ perDay })} />
        <NumberField label="Budget for Claude each month, in dollars" value={site.capUsd} most={500} step={0.5} onSave={(capUsd) => changeSite({ capUsd })} />
      </div>
    </section>
  )
}

// Saved as soon as it is a number that makes sense; otherwise the field goes back to the last one
function NumberField({ label, value, most, step, onSave }: { label: string; value: number; most: number; step: number; onSave: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <label className="adm-field">
      <span>{label}</span>
      <input
        className="input"
        type="number"
        min={0}
        max={most}
        step={step}
        value={draft ?? value}
        onChange={(e) => {
          setDraft(e.target.value)
          if (e.target.value && e.target.validity.valid) onSave(e.target.valueAsNumber)
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  )
}

function Reports({ reports, example }: { reports: Report[]; example: boolean }) {
  const toast = useToast()
  const open = reports.filter((r) => !r.done)
  const finished = reports.length - open.length
  const setDone = (id: string, done: boolean) => changeSite({ reports: reports.map((r) => (r.id === id ? { ...r, done } : r)) })
  return (
    <section>
      <h2>Problems and ideas</h2>
      {open.length ? (
        <ul className="adm-reports">
          {open.map((r) => (
            <li key={r.id}>
              <p>{r.text}</p>
              <div>
                <span>
                  {REPORT_KINDS[r.about]}, {pageName(r.page)}, {TIME.format(r.at)}
                </span>
                {!example && (
                  <Button
                    small
                    onClick={() => {
                      setDone(r.id, true)
                      toast('Marked as done', { label: 'Undo', run: () => setDone(r.id, false) })
                    }}
                  >
                    Done
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="adm-empty">{finished ? 'All done.' : 'Nobody has reported anything yet.'}</p>
      )}
      {finished > 0 && <p className="adm-note">{finished} marked as done.</p>}
    </section>
  )
}

function happened(e: SiteEvent): string {
  switch (e.kind) {
    case 'view':
      return `Someone opened ${pageName(e.page)}`
    case 'visit':
      return 'Someone signed in'
    case 'result':
      return `Someone made ${modeLabel(e.mode)}`
    case 'failed':
      return `${modeLabel(e.mode)} failed`
    case 'rating':
      return `${modeLabel(e.mode)} was ${e.good ? 'useful' : 'not useful'}`
  }
}

function Latest({ events }: { events: SiteEvent[] }) {
  const latest = events.slice(-8).reverse()
  return (
    <section>
      <h2>Latest</h2>
      {latest.length ? (
        <ol className="adm-latest">
          {latest.map((e, i) => (
            <li key={`${e.at}-${e.kind}-${i}`}>
              <span>{happened(e)}</span>
              <time dateTime={new Date(e.at).toISOString()}>{TIME.format(e.at)}</time>
            </li>
          ))}
        </ol>
      ) : (
        <p className="adm-empty">Nothing yet. Open Cipher in another tab and click around.</p>
      )}
    </section>
  )
}

function ClearNumbers() {
  const { events } = useSite()
  const toast = useToast()
  return (
    <div className="adm-clear">
      <Button
        variant="quiet"
        onClick={() => {
          changeSite({ events: [] })
          toast('The numbers start from zero', { label: 'Undo', run: () => changeSite({ events }) })
        }}
      >
        Start the numbers from zero
      </Button>
    </div>
  )
}
