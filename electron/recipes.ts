import type { JsonSchema } from './claude'
import { DATA_KINDS, type DataKind, type PairType } from './dataKinds'

// How training pairs are written for each kind of content

type Recipe = {
  role: string
  // What to write, by type of pair
  types: Partial<Record<PairType, string>>
  // Rules for the questions and answers of this kind
  rules: string[]
  // What makes a wrong answer convincing here
  flaw: string
  conversation: string
}

export const RECIPES: Record<DataKind, Recipe> = {
  articles: {
    role: 'teaches a language model the knowledge in an article, textbook or report',
    types: {
      fact: 'a precise question with a precise answer',
      explain: 'a request to explain how something works or what it means',
      compare: 'how two things the passage describes differ or relate',
      cause: 'why something happened, or what it led to',
      summary: 'a short summary of one specific idea',
    },
    rules: ['Prefer questions that need understanding over ones that only ask for a name or a date.', 'Explanations give the reason, not only the claim.'],
    flaw: 'a wrong detail, a reversed cause and effect, or a claim the passage does not support',
    conversation: 'a curious person who wants to understand the topic, and asks for more depth each time',
  },
  guides: {
    role: 'teaches a language model to guide people through tasks from a manual or how-to guide',
    types: {
      steps: 'how to do something, answered with all of its steps',
      problem: 'something that goes wrong, and how to fix it',
      requirement: 'what is needed before or during the task: tools, settings, amounts, conditions',
      warning: 'what to avoid, and what happens otherwise',
      explain: 'why a step is done, when the passage says so',
    },
    rules: [
      'Phrase questions the way someone doing the task would ask them, with the goal in mind.',
      'Answers with several steps are numbered lists. Give every step the passage gives, in the same order, and never add steps of your own.',
      'Put safety warnings and requirements before the step they belong to.',
      'If the passage only has some of the steps, ask only about the part it covers.',
    ],
    flaw: 'a missing or swapped step, a wrong setting or amount, or a left-out warning',
    conversation: 'someone in the middle of the task who gets stuck, and a patient helper',
  },
  rules: {
    role: 'teaches a language model to answer questions about laws, policies and contracts exactly',
    types: {
      rule: 'what is required, allowed or forbidden',
      scenario: 'a realistic situation someone describes, answered with the rule that applies and its outcome',
      exception: 'when a rule does not apply, or applies differently',
      definition: 'what a defined term means here',
    },
    rules: [
      'Name the law, policy or contract the rule comes from, and its section or article number when the passage gives one.',
      'Keep the exact strength of the wording: "must", "may" and "should" are not the same. Keep every condition, deadline and amount.',
      'Scenario answers start with the outcome, then give the rule behind it. If the outcome depends on something the situation leaves open, say on what.',
      'Never give advice that goes beyond what the text says.',
    ],
    flaw: 'a dropped condition or exception, a wrong deadline or amount, or "may" turned into "must"',
    conversation: 'someone describing their own case step by step, and an assistant that applies the rules carefully',
  },
  support: {
    role: 'teaches a language model to answer people the way a good support agent or expert does',
    types: {
      question: 'a common question, in everyday words',
      help: 'someone describes a problem or asks for help, sometimes vaguely or informally',
      explain: 'someone is confused and needs something explained simply',
    },
    rules: [
      'Write questions the way real people type them: some short, some informal, some with a bit of background. They still have to be clear on their own.',
      'Answers are warm, direct and complete: the solution first, then what to do next.',
      'If the passage is a conversation, turn what was said into good answers. Do not copy small talk, and do not answer with "the agent said".',
      'Never include names, phone numbers, addresses, order numbers or other personal details in questions or answers.',
    ],
    flaw: 'a friendly answer that promises something the source does not, skips the key step, or misses the actual problem',
    conversation: 'a customer or listener with a real problem, and a helpful expert who solves it in a few turns',
  },
  stories: {
    role: 'teaches a language model to understand and discuss a story, biography or historical narrative',
    types: {
      event: 'what happens, and in what order',
      person: 'who someone is, what they want, and how they relate to others',
      cause: 'why someone acts as they do, or what an event leads to',
      theme: 'an idea, feeling or image the passage builds up',
      summary: 'a short retelling of one scene or period',
    },
    rules: [
      'Name the people, and the story or its subject, in every question: "he" or "the narrator" alone means nothing without the passage.',
      'Separate what the text says from what it only suggests, using words like "seems" for the second.',
      'Retell in your own words. The quote field is the only place for long stretches of the original.',
    ],
    flaw: 'the wrong person, events in the wrong order, or a motive the text contradicts',
    conversation: 'two readers discussing the story, one asking and one who knows it well',
  },
  tables: {
    role: 'teaches a language model to read tables and answer questions about data exactly',
    types: {
      lookup: 'the exact value for one row and column',
      compare: 'two or more rows compared, with their values',
      ranking: 'the highest, lowest or top few within the rows shown',
      trend: 'how values change over time or across categories, with the values',
      explain: 'what the table shows, or what a column means',
    },
    rules: [
      'Say in every question what the data is about, with its period and unit: "In the 2024 sales table, ..." rather than "In row 3, ...".',
      'Copy every number exactly as written, with its unit. Never round, convert, add up or calculate anything, including differences and percentages.',
      'The rows below may be only part of the table, so never claim something about all of it, such as an overall highest value or a total, unless the passage says so.',
      'quote: copy the complete row or rows the answer uses, exactly as they are written, including separators. Join rows that are not next to each other with "...".',
    ],
    flaw: 'the value from a neighbouring row or column, a wrong unit, or a comparison the wrong way round',
    conversation: 'an analyst asking about specific values, and an assistant that answers with exact figures',
  },
  code: {
    role: 'teaches a language model to use a library, API or codebase correctly',
    types: {
      usage: 'how to do something with this code or API',
      example: 'a request for code, answered with a short working example and a sentence about it',
      parameter: 'what a parameter, option, field or return value does',
      problem: 'an error or surprising behaviour, and its fix',
      explain: 'how a piece of code works or why it is written that way',
    },
    rules: [
      'Name the library, module or function in every question.',
      'Put code in fenced blocks with the language named. Use only functions, parameters and values that appear in the passage: never invent an API.',
      'Copy names, defaults and types exactly.',
    ],
    flaw: 'a parameter that does not exist, a wrong default, or code that looks right but fails',
    conversation: 'a developer building something small, and an assistant that knows this code',
  },
}

export const PAIRS_PER_CHUNK = 6
export const THOROUGH_PAIRS_PER_CHUNK = 12

// Fewer pairs for a short passage, but not in proportion: a quarter of the text usually holds about half as much to ask
export function maxPairs(passageChars: number, chunkChars: number, thorough: boolean): number {
  const full = thorough ? THOROUGH_PAIRS_PER_CHUNK : PAIRS_PER_CHUNK
  return Math.max(2, Math.ceil(full * Math.sqrt(Math.min(1, passageChars / chunkChars))))
}

export type Overview = { title: string; language: string; summary: string }

// "tr" -> "Turkish, the language of the document"
function languageName(code: string): string {
  const name = code && new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' }).of(code)
  return name ? `${name}, the language of the document` : 'the same language as the passage'
}

type ChunkPrompt = { passage: string; before: string; overview: Overview; kind: DataKind; pairs: number; extras: boolean }

export function chunkPrompt({ passage, before, overview, kind, pairs, extras }: ChunkPrompt): string {
  const recipe = RECIPES[kind]
  const about = overview.summary ? `"${overview.title}" — ${overview.summary}` : `"${overview.title}"`
  const bullets = (items: string[]) => items.map((item) => `- ${item}`).join('\n')
  return [
    `You are building a fine-tuning dataset that ${recipe.role}.`,
    `The document: ${about}`,
    'Below is one passage from that document. Based ONLY on this passage, return:',
    'context: one or two sentences that place this passage within the whole document (which part it is and what it covers), so a search engine can find it later. Do not repeat the passage.',
    `pairs: up to ${pairs} instruction-response pairs. First work out what the passage has to teach, then spread the pairs over all of it, from beginning to end. Leave out anything trivial.
Types to choose from, mixed as the passage allows:
${bullets(Object.entries(recipe.types).map(([type, what]) => `${type}: ${what}`))}`,
    `Rules for every pair:
${bullets([
  'The instruction makes sense on its own to someone who has never seen the passage. Never refer to "the passage", "the text", "the document" or "this section": name the actual subject, and give the background needed to understand the question.',
  'The output answers the instruction completely, and says nothing the passage does not. If the passage does not fully answer a question, do not ask it.',
  'The output never mentions "the passage", "the text" or "the article" either, because its reader has none of them. Never write "the passage suggests": state the point itself, or name who says so ("researchers think").',
  'Add nothing you know from elsewhere, even when you recognize the topic: no places, names, dates or causes the passage leaves out.',
  'The instruction assumes nothing false. Who it is about, and in which situation, matches exactly who and what the passage talks about.',
  'Say everything once: never give the answer and then repeat it in other words.',
  'quote: copy, word for word, the sentence or sentences from the passage that the output is based on. Do not change, shorten or fix a single word.',
  ...recipe.rules,
  ...(extras
    ? [
        'variants: two other ways to ask for exactly the same thing, so that the same output is a complete and correct answer to them, word for word. Never switch to another person, case or detail. Each still names the subject. Make one short and casual, the way people type into a search box or chat, and one more detailed.',
        `rejected: a wrong answer for preference training. It has the same length, tone and format as the output, so that only the content gives it away. The flaw is ${recipe.flaw}. It must really be wrong according to the passage, and it sticks to its mistake: it never states the right version as well.`,
      ]
    : []),
  'No duplicate or near-duplicate pairs.',
  'Skip boilerplate such as tables of contents, reference lists, page headers and copyright notices. If the passage has little real content, return fewer pairs or an empty list.',
])}`,
    extras
      ? `conversation: a natural conversation of 4 to 6 messages based on this passage: ${recipe.conversation}. Start with the user and alternate. Follow-up questions build on earlier answers. The user brings up no numbers of their own that would need calculating. The assistant only states facts from the passage, and never mentions "the passage" or "the text": when something is not known, it says so plainly.`
      : '',
    `Write everything in ${languageName(overview.language)}: every instruction, output, variant, wrong answer and message, whatever language these rules are in.`,
    before ? `For orientation only, this is what comes right before the passage. It may explain who or what the passage means, but write no pairs about it and never quote it:\n${before}` : '',
    `Passage:\n${passage}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

const STRING = { type: 'string' }
const object = (properties: Record<string, unknown>): JsonSchema => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false })

export function chunkSchema(kind: DataKind, extras: boolean): JsonSchema {
  return object({
    context: STRING,
    pairs: {
      type: 'array',
      items: object({
        type: { type: 'string', enum: Object.keys(RECIPES[kind].types) },
        instruction: STRING,
        output: STRING,
        quote: STRING,
        ...(extras && { variants: { type: 'array', items: STRING }, rejected: STRING }),
      }),
    },
    ...(extras && { conversation: { type: 'array', items: object({ role: { type: 'string', enum: ['user', 'assistant'] }, content: STRING }) } }),
  })
}

export function overviewSchema(chooseKind: boolean): JsonSchema {
  return object({ title: STRING, language: STRING, summary: STRING, ...(chooseKind && { kind: { type: 'string', enum: DATA_KINDS.map((k) => k.id) } }) })
}

export function overviewPrompt(excerpt: string, chooseKind: boolean): string {
  return `Below is a document, or excerpts from its beginning, middle and end. Return:
- title: the document's title, or a short descriptive title if it has none
- language: the ISO 639-1 code of the document's main language, such as "en" or "tr"
- summary: two sentences on what the whole document covers, written in the document's language${
    chooseKind ? `\n- kind: what most of the document is made of:\n${DATA_KINDS.map((k) => `  - ${k.id}: ${k.from.toLowerCase()}`).join('\n')}` : ''
  }

Document:
${excerpt}`
}

type ReviewedPair = { instruction: string; output: string; variants: string[]; rejected: string }

export function reviewSchema(extras: boolean, conversation: boolean): JsonSchema {
  return object({
    reviews: {
      type: 'array',
      items: object({
        index: { type: 'integer' },
        issue: STRING,
        accurate: { type: 'boolean' },
        standalone: { type: 'boolean' },
        ...(extras && { wrong_variants: { type: 'array', items: { type: 'integer' } }, flawed_is_wrong: { type: 'boolean' } }),
        score: { type: 'integer' },
      }),
    },
    ...(conversation && { conversation_accurate: { type: 'boolean' } }),
  })
}

export function reviewPrompt(passage: string, kind: DataKind, pairs: ReviewedPair[], conversation: { role: string; content: string }[] | null, extras: boolean): string {
  return `You are checking a fine-tuning dataset that ${RECIPES[kind].role}. Below is a passage and a numbered list of question-answer pairs that were written from it.

For every pair, return:
- index: the pair's number
- issue: compare the question and the answer with the passage, claim by claim. Then name the claim with the weakest support and what the passage really says about it, in at most 25 words. Always fill this in.
- accurate: true only if every claim in the answer is supported by the passage, nothing important is left out, and the question assumes nothing false (such as asking what non-members may do when the passage is about members)
- standalone: true if the question is clear to someone who has not seen the passage${
    extras ? '\n- wrong_variants: the numbers of the other wordings that ask something else, so that the answer would be wrong or incomplete for them. Usually empty.\n- flawed_is_wrong: true if the flawed answer really is wrong according to the passage; false if it would also be acceptable, or if there is none' : ''
  }
- score: 1 to 5 for how useful the pair is as training data. 5: teaches something worth knowing, clearly asked and completely answered. 3: correct but plain. 1: trivial, vague or confusing.${
    conversation ? '\n\nAlso return conversation_accurate: true only if everything the assistant says in the conversation is supported by the passage.' : ''
  }

Be strict: a single unsupported claim makes accurate false.

Passage:
${passage}

Pairs:
${pairs.map((p, i) => `${i}. Q: ${p.instruction}\n   A: ${p.output}${extras ? p.variants.map((v, n) => `\n   Other wording ${n + 1}: ${v}`).join('') : ''}${extras && p.rejected ? `\n   Flawed answer: ${p.rejected}` : ''}`).join('\n')}${
    conversation ? `\n\nConversation:\n${conversation.map((m) => `${m.role}: ${m.content}`).join('\n')}` : ''
  }`
}
