import { useState } from 'react'
import type { Mode } from '../electron/types'
import { ModePicker } from '../src/screens/new/ModePicker'
import { SELLING } from './config'
import { useSite } from './demo/site'
import Hero from './Hero'
import { ButtonLink } from './parts'
import { plural } from '../src/lib/format'
import { PlanTable } from './Plans'

const questions = (perDay: number): [string, string][] => [
  ['Which files work?', 'PDF, Word, PowerPoint, Excel, EPUB, text, Markdown, CSV, HTML and images. You can also paste a link to a web page.'],
  ['Can I trust the result?', "Cipher checks quotes and numbers against your document, leaves out what it can't find, and tells you so. AI still makes mistakes, so look at the source for anything important."],
  ['What happens to my documents?', 'Claude, an AI service, reads them to make your result. They are not used for advertising, and you can delete your results at any time.'],
  ['Do I need to pay?', `No. Cipher is free and doesn't ask for a card. You get ${plural(perDay, 'result')} a day, because every result costs a little to make.`],
]

export default function Landing() {
  const [mode, setMode] = useState<Mode>('flashcards')
  const { perDay } = useSite()
  return (
    <>
      <section className="hero">
        <div className="hero-text">
          <h1>Turn a long document into something you can use</h1>
          <p>Drop in a PDF, a Word file or a link. Cipher makes a summary, flashcards or a quiz from it, ready to read, study or download.</p>
          <div className="hero-actions">
            <ButtonLink to="/new" primary>
              Add a document
            </ButtonLink>
            <span>Free, {plural(perDay, 'result')} a day</span>
          </div>
        </div>
        <Hero />
      </section>

      <section id="makes" className="band">
        <h2>One document, seven ways to use it</h2>
        <ModePicker value={mode} onChange={setMode} />
      </section>

      {SELLING && (
        <section id="plans" className="band band-split">
          <h2>Free for most days</h2>
          <PlanTable />
        </section>
      )}

      <section id="questions" className="band band-split">
        <h2>Good to know</h2>
        <div className="faq">
          {questions(perDay).map(([question, answer]) => (
            <details key={question} name="faq">
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  )
}
