import type { QuizQuestion } from '../../../electron/types'
import { CheckIcon } from '../../components/icons'
import { optionLetter } from './quiz'
import Quote from './Quote'

// Questions with their answers, to read. With `picks` it also shows what was chosen instead.
export default function AnswerList({ questions, shown, picks }: { questions: QuizQuestion[]; shown: number[]; picks?: Record<number, number> }) {
  return (
    <ol className="qz-list">
      {shown.map((i) => {
        const question = questions[i]
        return (
          <li key={i} value={i + 1}>
            <h3>{question.question}</h3>
            <ul>
              {question.options.map((option, n) => {
                const right = n === question.answer
                const wrong = !right && n === picks?.[i]
                return (
                  <li key={n} data-result={right ? 'right' : wrong ? 'wrong' : undefined}>
                    <span className="qz-letter">{optionLetter(n)}</span>
                    <span>{option}</span>
                    {right && (
                      <span className="qz-verdict">
                        <CheckIcon size={16} />
                        <span className="visually-hidden">Correct answer</span>
                      </span>
                    )}
                    {wrong && <span className="qz-verdict">Your answer</span>}
                  </li>
                )
              })}
            </ul>
            {question.explanation && <p>{question.explanation}</p>}
            <Quote quote={question.quote} />
          </li>
        )
      })}
    </ol>
  )
}
