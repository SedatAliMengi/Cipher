import { paragraphs, type Block, type Doc } from './doc'
import { optionLetter } from './quiz'

const bullets = (items: string[]) => items.map((item) => `- ${item.replace(/\n+/g, ' ')}`).join('\n')
const cell = (value: string) => value.replace(/\|/g, '\\|').replace(/\n+/g, ' ')

function blockText(block: Block): string {
  switch (block.type) {
    case 'prose':
      return paragraphs(block.text).join('\n\n')
    case 'list':
    case 'references':
      return bullets(block.items)
    case 'facts':
      return block.items.map((f) => `- ${f.text.replace(/\n+/g, ' ')}${f.quote ? `\n  > ${f.quote.replace(/\n+/g, ' ')}` : ''}`).join('\n')
    case 'glossary':
      return bullets(block.items.map((d) => `**${d.term}**: ${d.definition}`))
    case 'details':
      return bullets(block.rows.map(([label, value]) => `**${label}**: ${value}`))
    case 'metrics':
      return ['| Metric | Value | Change | Context |', '|---|---|---|---|', ...block.rows.map((m) => `| ${cell(m.metric)} | ${cell(m.value)} | ${cell(m.change)} | ${cell(m.context)} |`)].join('\n')
    case 'quiz':
      return block.items.map((q, i) => `${i + 1}. ${q.question}\n${q.options.map((o, n) => `   - ${optionLetter(n)}. ${o}`).join('\n')}`).join('\n\n')
    case 'answers':
      return block.items.map((q, i) => `${i + 1}. **${optionLetter(q.answer)}. ${q.options[q.answer]}**${q.explanation ? ` ${q.explanation}` : ''}`).join('\n')
    case 'datasets':
      return block.sets.map((s) => `### ${s.label}\n\n${bullets(s.values)}`).join('\n\n')
  }
}

export function markdown(title: string, page: Doc): string {
  return [
    `# ${title}`,
    page.title && page.title !== title ? `**${page.title}**` : '',
    page.lead,
    page.level ? `Level: ${page.level}` : '',
    ...page.sections.map((s) => `## ${s.heading}\n\n${blockText(s.block)}`),
  ]
    .filter(Boolean)
    .join('\n\n')
    .concat('\n')
}
