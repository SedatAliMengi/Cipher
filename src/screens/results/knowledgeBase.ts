import { definitions, doc, facts, list, rows, text } from './doc'

export function knowledgeBase(data: Record<string, unknown>) {
  const entities = rows(data.entities).map((e) => ({ term: text(e.name), definition: text(e.role) })).filter((e) => e.term)
  return doc({ title: text(data.main_topic) }, [
    ['Summary', { type: 'prose', text: text(data.summary) }],
    ['Key facts', { type: 'facts', items: facts(data.key_facts, 'fact') }],
    ['Concepts', { type: 'glossary', items: definitions(data.key_concepts) }],
    ['People, places and names', { type: 'glossary', items: entities }],
    ['Connections', { type: 'list', style: 'columns', items: list(data.connections_to_other_topics) }],
    ['Open questions', { type: 'list', style: 'questions', items: list(data.questions_raised) }],
  ])
}
