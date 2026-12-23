import { doc, facts, list, text } from './doc'

export function academicResearch(data: Record<string, unknown>) {
  const method: [string, string][] = [
    ['Type', text(data.research_type)],
    ['Approach', text(data.methodology)],
    ['Sample and data', text(data.sample_and_data)],
  ]
  const paper: [string, string][] = [
    ['Authors', list(data.authors).join(', ')],
    ['Year', text(data.year)],
  ]
  return doc({ title: text(data.title) }, [
    ['Paper', { type: 'details', rows: paper.filter(([, value]) => value) }],
    ['Hypothesis', { type: 'prose', large: true, text: text(data.hypothesis) }],
    ['Findings', { type: 'prose', text: text(data.findings) }],
    ['Main results', { type: 'facts', items: facts(data.key_results, 'result') }],
    ['What it means', { type: 'prose', text: text(data.implications) }],
    ['Method', { type: 'details', rows: method.filter(([, value]) => value) }],
    ['Limitations', { type: 'prose', text: text(data.limitations) }],
    ['Future work', { type: 'prose', text: text(data.future_research) }],
    ['Key figures', { type: 'list', style: 'columns', items: list(data.key_figures) }],
    ['References', { type: 'references', items: list(data.citations) }],
  ])
}
