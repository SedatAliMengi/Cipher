import type { CSSProperties } from 'react'
import { ProgressBar } from '../src/components/ui'
import { modeInk, modeLabel, plural } from '../src/lib/format'
import { SELLING } from './config'
import { EARLIER, PLANS, useAccount, usePerDay } from './demo/account'
import { ButtonLink } from './parts'
import { NeedsAccount } from './Shell'

const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short' })

export default function Usage() {
  const { person, plan, today } = useAccount()
  const perDay = usePerDay()
  const { name, files } = PLANS[plan]
  if (!person) return <NeedsAccount title="Sign in to see your usage">You get {perDay} free results a day. This page shows how many are left.</NeedsAccount>

  const used = Math.min(today.length, perDay)
  const left = perDay - used
  const week = [...EARLIER, today.length].map((count, i) => ({ count, day: i === 6 ? 'Today' : DAY.format(Date.now() - (6 - i) * 86_400_000) }))
  const most = Math.max(...week.map((d) => d.count), 1)
  const kinds = [...new Set(today)]

  return (
    <div className="page usage">
      <div className="page-head">
        <div>
          <h1 className="page-title">{left ? `${plural(left, 'result')} left today` : "You've used today's results"}</h1>
          <p className="page-lead">
            {SELLING ? `${name} plan, ${plural(perDay, 'result')} a day.` : `Cipher is free, with ${plural(perDay, 'result')} a day.`} New ones are ready at midnight.
          </p>
        </div>
        {SELLING && plan === 'free' && <ButtonLink to="/plans">See plans</ButtonLink>}
      </div>

      {/* One pen stroke for every result, in the colour of what was made */}
      {perDay <= 20 ? (
        <div className="tally" role="img" aria-label={`${used} of ${perDay} used`} style={{ '--slots': Math.min(perDay, 10) || 1 } as CSSProperties}>
          {Array.from({ length: perDay }, (_, i) => (
            <span key={i} className="tally-slot">
              {today[i] && <span className="stroke" style={{ '--ink': modeInk(today[i]), animationDelay: `${120 + i * 90}ms` } as CSSProperties} />}
            </span>
          ))}
        </div>
      ) : (
        <ProgressBar done={used} total={perDay} label="Results used today" />
      )}
      {kinds.length > 0 && (
        <ul className="tally-key">
          {kinds.map((mode) => (
            <li key={mode} style={{ '--ink': modeInk(mode) } as CSSProperties}>
              {modeLabel(mode)} <span>{today.filter((m) => m === mode).length}</span>
            </li>
          ))}
        </ul>
      )}

      <section className="set-section">
        <div className="set-head">
          <h2>Last 7 days</h2>
        </div>
        <ol className="week">
          {week.map(({ count, day }, i) => (
            <li key={day} aria-label={`${day}: ${plural(count, 'result')}`}>
              <span className="week-count">{count}</span>
              <span className="week-bar" style={{ height: `${(count / most) * 100}%`, animationDelay: `${i * 40}ms` }} />
              <span className="week-day">{day}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="set-section">
        <div className="set-head">
          <h2>What counts</h2>
        </div>
        <dl className="set-facts">
          <dt>One document, one kind</dt>
          <dd>1 result</dd>
          <dt>{plural(files, 'document')} at once</dt>
          <dd>{plural(files, 'result')}</dd>
          <dt>Clean text</dt>
          <dd>Doesn't count</dd>
          <dt>Opening or downloading again</dt>
          <dd>Doesn't count</dd>
          <dt>A job that fails</dt>
          <dd>Doesn't count</dd>
        </dl>
      </section>
    </div>
  )
}
