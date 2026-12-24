import { definitions, doc, facts, list, rows, text, type Block } from './doc'

// An explanation of the document, and the study itself when it is a research paper.
// Results from before December 2026 only describe a study, so they have no overview, explanation, terms or debates.
export function academicResearch(data: Record<string, unknown>) {
  const type = text(data.research_type)
  const paper: [string, string][] = [
    ['Authors', list(data.authors).join(', ')],
    ['Year', text(data.year)],
  ]
  const method: [string, string][] = [
    ['Type', type === 'not a study' ? '' : type],
    ['Approach', text(data.methodology)],
    ['Sample and data', text(data.sample_and_data)],
  ]
  const chapters = rows(data.explanation).map((c): [string, Block] => [text(c.heading) || 'Explanation', { type: 'prose', text: text(c.text) }])
  return doc({ title: text(data.title) }, [
    ['About', { type: 'details', rows: paper.filter(([, value]) => value) }],
    ['Overview', { type: 'prose', text: text(data.overview) }],
    ['Hypothesis', { type: 'prose', large: true, text: text(data.hypothesis) }],
    ['Findings', { type: 'prose', text: text(data.findings) }],
    ['Method', { type: 'details', rows: method.filter(([, value]) => value) }],
    ...chapters,
    ['Main results', { type: 'facts', items: facts(data.key_results, 'result') }],
    ['What it means', { type: 'prose', text: text(data.implications) }],
    ['Debates and open questions', { type: 'list', style: 'ruled', items: list(data.debates) }],
    ['Limitations', { type: 'prose', text: text(data.limitations) }],
    ['Future work', { type: 'prose', text: text(data.future_research) }],
    ['Key terms', { type: 'glossary', items: definitions(data.key_terms) }],
    ['Key figures', { type: 'list', style: 'columns', items: list(data.key_figures) }],
    // Only a study's bibliography is copied in full
    [type === 'not a study' ? 'Selected references' : 'References', { type: 'references', items: list(data.citations) }],
  ])
}
