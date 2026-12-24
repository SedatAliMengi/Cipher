import { definitions, doc, list, text } from './doc'

export function studentSummary(data: Record<string, unknown>) {
  return doc({ title: text(data.title), lead: text(data.one_liner), level: text(data.difficulty_level) }, [
    ['In plain words', { type: 'prose', text: text(data.summary) }],
    ['Think of it like this', { type: 'prose', aside: true, text: text(data.comparison) }],
    ['Why it matters', { type: 'prose', text: text(data.why_it_matters) }],
    ['Key points', { type: 'list', items: list(data.key_points) }],
    ['Easy to mix up', { type: 'list', items: list(data.common_mixups) }],
    ['Words to know', { type: 'glossary', items: definitions(data.definitions) }],
  ])
}
