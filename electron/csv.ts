import { cardsOf } from '../src/screens/results/flashcards'
import { optionLetter, questionsOf } from '../src/screens/results/quiz'

// `separator` is the one Excel expects on this computer: a comma, or a semicolon where the comma is the decimal sign
export function csvFile(mode: 'flashcards' | 'quiz', data: Record<string, unknown>, separator: string): string {
  const rows = mode === 'quiz' ? quizRows(data) : [['Front', 'Back', 'Topic', 'Quote'], ...cardsOf(data).map((c) => [c.front, c.back, c.topic, c.quote])]
  // Excel only reads UTF-8 correctly when the file starts with this mark
  return `\ufeff${rows.map((row) => row.map(field).join(separator)).join('\r\n')}\r\n`
}

function quizRows(data: Record<string, unknown>): string[][] {
  const questions = questionsOf(data)
  const options = Array.from({ length: Math.max(2, ...questions.map((q) => q.options.length)) }, (_, n) => n)
  return [
    ['Question', ...options.map((n) => `Option ${optionLetter(n)}`), 'Answer', 'Explanation', 'Topic', 'Quote'],
    ...questions.map((q) => [q.question, ...options.map((n) => q.options[n] ?? ''), optionLetter(q.answer), q.explanation, q.topic, q.quote]),
  ]
}

// A spreadsheet would run a text that starts like a formula, so those get an apostrophe in front. Plain numbers such as -5% are fine.
function field(value: string): string {
  const risky = /^\s*[=+\-@]/.test(value) && !/^[+-][\d.,\s]+%?$/.test(value)
  return `"${(risky ? `'${value}` : value).replace(/"/g, '""')}"`
}
