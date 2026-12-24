import type { DocumentMode } from '../../../electron/types'
import { academicResearch } from './academicResearch'
import { analytics } from './analytics'
import type { Doc } from './doc'
import { flashcards } from './flashcards'
import { knowledgeBase } from './knowledgeBase'
import { plainText } from './plainText'
import { quiz } from './quiz'
import { studentSummary } from './studentSummary'

export const VIEWS: Record<DocumentMode, (data: Record<string, unknown>) => Doc> = {
  'knowledge-base': knowledgeBase,
  'student-summary': studentSummary,
  'academic-research': academicResearch,
  analytics,
  flashcards,
  quiz,
  'plain-text': plainText,
}
