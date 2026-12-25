import { useEffect, useRef, useState, type RefObject } from 'react'
import type { QuizQuestion } from '../../../electron/types'
import { CheckIcon, CloseIcon } from '../../components/icons'
import { reducedMotion } from '../../components/motion'
import { Button, Segmented } from '../../components/ui'
import { plural } from '../../lib/format'
import { useKeys } from '../dataset/useKeys'
import AnswerList from './AnswerList'
import Progress from './Progress'
import './quiz.css'
import { newRound, readSession, type QuizSession } from './quizSession'
import { Marked } from './Quote'
import { useStored } from './useStored'

type View = 'answer' | 'read'
// `shown` is the session the focus has followed so far. It differs from `session` only after an answer or a button, not when the page opens.
type Props = { questions: QuizQuestion[]; session: QuizSession; setSession: (session: QuizSession) => void; shown: RefObject<QuizSession> }

const everything = (questions: QuizQuestion[]) => questions.map((_, i) => i)

export default function QuizView({ questions, storageKey }: { questions: QuizQuestion[]; storageKey: string }) {
  const [session, setSession] = useStored(`cipher.quiz.${storageKey}`, (saved) => readSession(saved, questions))
  const [view, setView] = useState<View>('answer')
  const shown = useRef(session)
  const props = { questions, session, setSession, shown }
  return (
    <>
      <div className="res-tools">
        <Segmented<View>
          label="View"
          value={view}
          options={[
            { value: 'answer', label: 'Take the quiz' },
            { value: 'read', label: 'All answers' },
          ]}
          onChange={setView}
        />
        {view === 'read' && <p className="res-count">{plural(questions.length, 'question')}</p>}
      </div>
      {view === 'read' ? <AnswerList questions={questions} shown={everything(questions)} /> : session.at < session.round.length ? <Question {...props} /> : <Score {...props} />}
    </>
  )
}

function Question({ questions, session, setSession, shown }: Props) {
  const { round, at, picks } = session
  const question = questions[round[at]]
  const pick = picks[round[at]] as number | undefined
  const answered = pick !== undefined
  const heading = useRef<HTMLHeadingElement>(null)
  const feedback = useRef<HTMLDivElement>(null)

  const choose = (option: number) => {
    if (!answered) setSession({ ...session, picks: { ...picks, [round[at]]: option } })
  }
  const goOn = () => answered && setSession({ ...session, at: at + 1 })

  // The focus follows the quiz: to the button after an answer, to the next question after the button.
  useEffect(() => {
    if (shown.current === session) return
    shown.current = session
    if (!answered) return heading.current?.focus()
    feedback.current?.querySelector('button')?.focus({ preventScroll: true })
    feedback.current?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'instant' : 'smooth' })
  }, [session, answered, shown])

  useKeys({ Enter: goOn, ...Object.fromEntries(question.options.slice(0, 9).map((_, i) => [String(i + 1), () => choose(i)])) })

  return (
    <section aria-label="Quiz">
      <Progress label="Questions answered" done={at + (answered ? 1 : 0)} count={round.length}>
        Question {at + 1} of {round.length}
      </Progress>
      <div key={round[at]} className="qz-question">
        <h2 ref={heading} tabIndex={-1}>
          {question.question}
        </h2>
        <ol className="qz-options">
          {question.options.map((option, i) => {
            const right = answered && i === question.answer
            const wrong = answered && i === pick && !right
            return (
              <li key={i}>
                <button
                  type="button"
                  disabled={answered}
                  data-result={right ? 'right' : wrong ? 'wrong' : answered ? 'other' : undefined}
                  // The second click of a double click on "Next question" lands here
                  onClick={(e) => e.detail < 2 && choose(i)}
                >
                  <span className="qz-mark">{right ? <CheckIcon /> : wrong ? <CloseIcon /> : <kbd>{i + 1}</kbd>}</span>
                  <span>{option}</span>
                  {(right || wrong) && <span className="qz-verdict">{wrong ? 'Your answer' : 'Correct answer'}</span>}
                </button>
              </li>
            )
          })}
        </ol>
        {answered && (
          <div ref={feedback} className="qz-feedback">
            <div role="status">
              <h3>{pick === question.answer ? 'Correct' : 'Not this time'}</h3>
              {question.explanation && <p>{question.explanation}</p>}
            </div>
            {question.quote && <Marked quote={question.quote} />}
            <Button variant="primary" onClick={goOn}>
              {at + 1 < round.length ? 'Next question' : 'See your score'}
              <kbd>Enter</kbd>
            </Button>
          </div>
        )}
      </div>
    </section>
  )
}

function Score({ questions, session, setSession, shown }: Props) {
  const { round, picks } = session
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (shown.current === session) return
    shown.current = session
    heading.current?.focus()
  }, [session, shown])

  const missed = round.filter((i) => picks[i] !== questions[i].answer)
  const some = missed.length > 0 && missed.length < questions.length
  return (
    <section aria-label="Your score">
      <div className="qz-score">
        <h2 ref={heading} tabIndex={-1}>
          <span className="res-marked">
            {round.length - missed.length} of {round.length} right
          </span>
        </h2>
        <p>{missed.length ? `Below ${missed.length === 1 ? 'is the one' : `are the ${missed.length}`} you missed, with the right answer.` : 'You missed nothing.'}</p>
        <div>
          {some && (
            <Button variant="primary" onClick={() => setSession(newRound(missed))}>
              {missed.length === 1 ? 'Try the missed one again' : 'Try the missed ones again'}
            </Button>
          )}
          <Button onClick={() => setSession(newRound(everything(questions)))}>{round.length < questions.length ? `Take all ${questions.length} again` : 'Start over'}</Button>
        </div>
      </div>
      {missed.length > 0 && <AnswerList questions={questions} shown={missed} picks={picks} />}
    </section>
  )
}
