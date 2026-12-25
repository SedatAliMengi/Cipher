import type { ReactNode } from 'react'
import type { Mode } from '../../../electron/types'

// What each kind of result looks like, always made from the same imaginary report, so the kinds can be compared.
// The mode's ink marks what the kind is about; amber marks words found in the document, as everywhere in Cipher.
export const SAMPLES: Record<Mode, ReactNode> = {
  'student-summary': (
    <>
      <h3>City bikes, one year on</h3>
      <p>
        People use the bikes <span className="inked">twice as much</span> as planned. Most trips are short: from home to the station, and back again in the evening.
      </p>
      <p>That is good news for the city, but it leaves some racks empty by nine in the morning.</p>
    </>
  ),
  flashcards: (
    <div className="new-cards">
      <div className="new-card">
        <p>Why are some racks empty by nine?</p>
      </div>
      <div className="new-card new-card-back">
        <p>Everyone rides to the station at the same time.</p>
      </div>
    </div>
  ),
  quiz: (
    <>
      <h3>When are most of the bikes in use?</h3>
      <ul className="new-options-sample">
        <li>At the weekend</li>
        <li className="new-right">Before nine in the morning</li>
        <li>Late in the evening</li>
      </ul>
      <p>People ride them to the station on their way to work.</p>
    </>
  ),
  'academic-research': (
    <>
      <h3>Why the trips are so short</h3>
      <p>
        The report describes the <span className="inked">last-mile problem</span>: the distance between home and public transport is often too long to walk and too short to drive.
      </p>
      <p>Shared bikes fill this gap, which explains why demand follows the train timetable and not the weather.</p>
    </>
  ),
  'knowledge-base': (
    <>
      <h3>
        <span className="inked">2.1 million trips</span> in the first year
      </h3>
      <p className="new-quote">
        “<mark>A total of 2.1 million trips was recorded</mark> between March and February.”
      </p>
      <h3>
        <span className="inked">Docking station</span>
      </h3>
      <p>A rack where bikes are locked and picked up.</p>
    </>
  ),
  analytics: (
    <>
      <dl className="new-figures">
        <div>
          <dt>Trips</dt>
          <dd>2.1 million</dd>
          <dd>up 34%</dd>
        </div>
        <div>
          <dt>Bikes</dt>
          <dd>1,850</dd>
          <dd>up 12%</dd>
        </div>
      </dl>
      <div className="new-bars">
        {[38, 45, 62, 71, 88, 100].map((height) => (
          <span key={height} style={{ height: `${height}%` }} />
        ))}
      </div>
    </>
  ),
  'plain-text': (
    <>
      <h3>1. Use of the bikes</h3>
      <p>In the first year, residents made 2.1 million trips. Most of them began within 300 metres of a station.</p>
      <h3>2. Costs</h3>
      <p>Repairs cost less than expected, because fewer bikes were damaged.</p>
    </>
  ),
  'ai-data': (
    <>
      <h3>Why are some racks empty by nine?</h3>
      <p>Because most people ride from home to the station at the same time.</p>
      <p className="new-quote">
        “<mark>By nine o'clock, a third of the racks are empty.</mark>”
      </p>
    </>
  ),
}
