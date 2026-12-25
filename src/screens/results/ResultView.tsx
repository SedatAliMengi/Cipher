import type { DocumentMode } from '../../../electron/types'
import { Notice } from '../../components/ui'
import { text } from './doc'
import DocView from './DocView'
import { cardsOf } from './flashcards'
import FlashcardsView from './FlashcardsView'
import { questionsOf } from './quiz'
import QuizView from './QuizView'
import TextView from './TextView'
import { VIEWS } from './views'

export type Data = Record<string, unknown>

// One result as the page made for its mode. `id` is what its progress is remembered under.
export default function ResultView({ mode, data, id, title }: { mode: DocumentMode; data: Data; id: string; title: string }) {
  const problem = text(data.error)
  if (problem) return <Notice>{problem}</Notice>

  if (mode === 'flashcards') {
    const cards = cardsOf(data)
    if (cards.length) return <FlashcardsView cards={cards} storageKey={id} />
  } else if (mode === 'quiz') {
    const questions = questionsOf(data)
    if (questions.length) return <QuizView questions={questions} storageKey={id} />
  } else if (mode === 'plain-text') {
    const content = text(data.text)
    if (content) return <TextView text={content} />
  } else {
    const page = VIEWS[mode]?.(data)
    if (page && (page.lead || page.sections.length)) return <DocView page={page} runTitle={title} />
  }
  return <p className="res-nothing">There is nothing to show here. Under Details you can look at the raw data.</p>
}
