import { doc, list, rows, text } from './doc'

export function analytics(data: Record<string, unknown>) {
  const metrics = rows(data.key_metrics)
    .map((m) => ({ metric: text(m.metric), value: text(m.value), change: text(m.change), context: text(m.context) }))
    .filter((m) => m.metric || m.value)
  const sets = rows(data.visualizable_data)
    .map((s) => ({ label: text(s.label), values: list(s.values) }))
    .filter((s) => s.values.length)
  const about: [string, string][] = [
    ['Document', text(data.document_type)],
    ['Period', text(data.period)],
  ]
  return doc({ lead: text(data.headline) }, [
    ['About', { type: 'details', rows: about.filter(([, value]) => value) }],
    ['Key metrics', { type: 'metrics', rows: metrics }],
    ['Insights', { type: 'list', style: 'ruled', items: list(data.insights) }],
    ['Data', { type: 'datasets', sets }],
    ['Trends', { type: 'list', items: list(data.trends) }],
    ['Patterns', { type: 'list', items: list(data.patterns) }],
    ['Anomalies', { type: 'list', items: list(data.anomalies) }],
    ['Data sources', { type: 'list', style: 'columns', items: list(data.data_sources) }],
  ])
}
