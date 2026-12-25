// The kinds of content AI training data can be made from, each with its own recipe (see recipes.ts).
// No Node imports here, so the interface can use this too.

export type DataKind = 'articles' | 'guides' | 'rules' | 'support' | 'stories' | 'tables' | 'code'

export const DATA_KINDS: { id: DataKind; label: string; from: string; teaches: string; example: string }[] = [
  {
    id: 'articles',
    label: 'Articles and textbooks',
    from: 'Articles, textbooks, reports and encyclopedias',
    teaches: 'Facts, explanations, comparisons and causes',
    example: 'Why does UV light make water safe to drink?',
  },
  {
    id: 'guides',
    label: 'Guides and manuals',
    from: 'Manuals, how-to guides, recipes and work instructions',
    teaches: 'Complete steps in order, fixes for problems, and warnings',
    example: 'How do I replace the filter, and what should I turn off first?',
  },
  {
    id: 'rules',
    label: 'Rules and contracts',
    from: 'Laws, policies, contracts and terms',
    teaches: 'What a rule says, how it applies to a situation, and its exceptions',
    example: 'I bought it three weeks ago and opened the box. Can I still return it?',
  },
  {
    id: 'support',
    label: 'FAQs and conversations',
    from: 'FAQs, support chats, interviews and transcripts',
    teaches: 'Helpful replies to questions asked the way people really ask them',
    example: "hey, my order still isn't here, what now?",
  },
  {
    id: 'stories',
    label: 'Stories and biographies',
    from: 'Novels, short stories, biographies and histories told as a story',
    teaches: 'What happens, who the people are, and why they act as they do',
    example: 'Why does Leyla hide the letter from her brother?',
  },
  {
    id: 'tables',
    label: 'Tables and statistics',
    from: 'Spreadsheets, price lists, statistics and data tables',
    teaches: 'Looking up exact values, comparing rows and spotting the highest or lowest',
    example: 'Which region sold the most in March, and how much?',
  },
  {
    id: 'code',
    label: 'Code and technical docs',
    from: 'Source code, API references and developer documentation',
    teaches: 'How to use functions, with working examples, parameters and errors',
    example: 'How do I upload a file with a 30 second timeout?',
  },
]

// What a single pair practises
export const PAIR_TYPES = {
  fact: 'Fact',
  explain: 'Explanation',
  compare: 'Comparison',
  cause: 'Cause and effect',
  summary: 'Summary',
  steps: 'Steps',
  problem: 'Problem and fix',
  requirement: 'Requirement',
  warning: 'Warning',
  rule: 'Rule',
  scenario: 'Situation',
  exception: 'Exception',
  definition: 'Definition',
  question: 'Everyday question',
  help: 'Request for help',
  event: 'Event',
  person: 'Character',
  theme: 'Theme',
  lookup: 'Exact value',
  ranking: 'Highest or lowest',
  trend: 'Trend',
  usage: 'How to use it',
  example: 'Code example',
  parameter: 'Parameter',
} as const

export type PairType = keyof typeof PAIR_TYPES

export const isDataKind = (value: unknown): value is DataKind => DATA_KINDS.some((k) => k.id === value)
export const isPairType = (value: unknown): value is PairType => typeof value === 'string' && Object.keys(PAIR_TYPES).includes(value)
export const kindLabel = (kind: DataKind) => DATA_KINDS.find((k) => k.id === kind)!.label

// The kinds that occur in a list of pairs, most frequent first
export function countKinds(pairs: { kind?: DataKind }[]): [DataKind, number][] {
  const counts = new Map<DataKind, number>()
  for (const { kind } of pairs) if (kind) counts.set(kind, (counts.get(kind) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])
}
