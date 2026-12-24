import type { QuizQuestion } from '../../../electron/types'
import { doc, rows, text } from './doc'

export const questionsOf = (data: Record<string, unknown>): QuizQuestion[] =>
  rows(data.questions)
    .map((q) => ({
      question: text(q.question),
      options: Array.isArray(q.options) ? q.options.map(text) : [],
      answer: typeof q.answer === 'number' ? q.answer : -1,
      explanation: text(q.explanation),
      topic: text(q.topic),
      quote: text(q.quote),
    }))
    .filter((q) => q.question && q.options[q.answer])

// "A", "B", …
export const optionLetter = (index: number) => String.fromCharCode(65 + index)

// For downloads and "Copy text": a quiz to print, with the answers at the end
export function quiz(data: Record<string, unknown>) {
  const items = questionsOf(data)
  return doc({ title: text(data.title) }, [
    ['Questions', { type: 'quiz', items }],
    ['Answers', { type: 'answers', items }],
  ])
}
