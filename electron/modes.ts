import { chunkText } from './aiData'
import { cardParts, charsPerToken, entryCount, entryRequest, isCardMode, joinEntries, topicsOf } from './cards'
import { areDifferent, areTogether, changeBetween } from './change'
import { askForJson, describeEnd, isOutage, readPieces, RefusalError, WholeDocumentError, type ClaudeClient, type JsonSchema } from './claude'
import { createQuoteFinder, knownNumbers, unknownNumbers } from './evidence'
import { normalizeText } from './formats'
import type { Hooks } from './jobs'
import { numberedReferences, withoutReferences } from './references'
import type { DocumentData, DocumentMode, ProcessOptions } from './types'

// Longer documents are read in parts of about this many characters. That is 25,000 tokens of English and 40,000 of Turkish,
// well inside what every Claude model can read, and small enough for a part's result to fit in one reply.
const PART_CHARS = 100_000
// The most results (as JSON) merged by one request; more are merged in groups first
const MERGE_CHARS = 250_000
// A part whose result doesn't fit in one reply is halved, but never when it's shorter than this
const MIN_SPLIT_CHARS = 15_000
// A part Claude refuses is read once more in pieces of about this size, so that only the piece it won't read is missing
const REFUSED_PIECE_CHARS = 6000

// Fields with something to add from every part, when the parts are put together without Claude
const JOINED_TEXTS = ['summary', 'overview', 'methodology', 'sample_and_data', 'findings', 'implications', 'limitations', 'future_research']

// Clean text is made without a prompt, in cleanText.ts
export type PromptMode = Exclude<DocumentMode, 'plain-text'>

type ModeSpec = {
  prompt: string
  fields: Record<string, JsonSchema>
  // Only for modes that reject unsuitable documents: what to check, and what the user is told
  suitable?: { check: string; rejection: string; advice: string }
  mergeRules: string[]
  // The most entries a list may have. The API can't enforce this, so longer lists are cut.
  limits: Record<string, number>
  // Lists that must stay complete: joined here instead of by Claude. The function says when two entries are the same.
  joined: Record<string, (entry: string) => string>
  // Lists whose entries carry a quote, which is checked against the document
  quoted?: string[]
  // Fields where text with a number the document doesn't contain is taken out. In all others such a number is only pointed out,
  exact?: string[]
  // except in these, which may use numbers of their own
  free?: string[]
}

type Result = Record<string, unknown>

// What an entry is about: without one of these, the rest of it is worth nothing
const CORE_PARTS = ['fact', 'result', 'value', 'values']

const text = (description: string): JsonSchema => ({ type: 'string', description })
const list = (description: string, items: JsonSchema = { type: 'string' }): JsonSchema => ({ type: 'array', description, items })
const object = (properties: Record<string, JsonSchema>): JsonSchema => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})

// What the instructions for flashcards and quizzes have in common
const FOR_WHOM = 'for people who have to know what it says: someone at work with a contract, report, policy or manual, or a student before an exam'
const ENTRY_RULES = `- Ask about what someone needs to know or act on: terms, rules, amounts, deadlines, duties, exceptions, causes, steps, results. Leave out trivia, advertising, boilerplate, contact details, how the document is laid out, and everything in a bibliography or reference list.
- Every one must be clear to someone who can't see the document: name the subject (which contract, company, device, law or study) instead of "it" or "this". Never write "according to the document", "in the passage" or anything like it.
- Cover the whole document, not only its beginning, with the most important first. Never ask the same thing twice.
- Copy numbers, dates and units exactly as the document writes them, and keep numbers written as words that way ("thirty days", not "30 days"). Never calculate, round or convert.
- Copy each quote character for character: one sentence or table row, not shortened and not put together from several places.`
const TOPIC = text('The part of the subject it belongs to, in one to three words. Use few topics, about one for every five to ten entries, and write the same topic the same way every time.')

const MODES: Record<PromptMode, ModeSpec> = {
  'knowledge-base': {
    prompt: `You are building an entry for a knowledge base that people and AI systems will search. Someone who only finds one entry of it must still understand that entry.

- Every fact, concept and entity stands on its own: name the subject instead of writing "it", "the company" or "this method".
- Prefer specific facts (who, what, when, how much, under which condition) over general statements. One fact per entry, and nothing in it that its quote doesn't say.
- Cover the whole document, not only its beginning. Leave out trivia, advertising and boilerplate.`,
    fields: {
      main_topic: text('The primary subject of the document, in a few words'),
      summary: text('Summary of the document in 2-3 paragraphs. Start with its most important point.'),
      key_facts: list(
        'The facts worth remembering, most important first. About 8 to 25, depending on how much the document says.',
        object({ quote: text('The sentence or sentences in the document that state it, copied word for word'), fact: text('What the quote says, in one clear, finished sentence') })
      ),
      key_concepts: list('Important terms and ideas', object({ term: text('Name of the concept'), definition: text('What it means in this document, in one or two sentences') })),
      entities: list(
        'The people, organizations, places, products, laws and works that matter in the document. Not every name that is mentioned, and never a date.',
        object({
          name: text('Full name as the document writes it'),
          type: { type: 'string', enum: ['person', 'organization', 'place', 'product', 'law', 'work', 'event', 'other'] },
          role: text('Who or what it is, and its part in the document, in one sentence'),
        })
      ),
      connections_to_other_topics: list('Related fields or topics, each with a few words on how it relates'),
      questions_raised: list('Questions the document leaves open. Never questions it answers.'),
    },
    mergeRules: [
      'Keep at most 60 key_facts, 40 key_concepts, 30 entities, 15 connections_to_other_topics and 15 questions_raised: the most important ones, from every part.',
      'Copy every quote exactly. Leave out questions_raised that another part answers.',
    ],
    limits: {},
    joined: {},
    quoted: ['key_facts'],
    exact: ['key_facts'],
  },

  'student-summary': {
    prompt: `You are a tutor explaining a document to a 16-year-old student who has never heard of this topic before. Use short sentences. Use everyday words. Cut all academic jargon. If you must use a technical term, immediately explain it in brackets in plain words.

Simple never means wrong: keep every number, name and condition correct, and leave something out rather than bend it.`,
    fields: {
      title: text('The topic in plain words, max 10 words'),
      difficulty_level: { type: 'string', enum: ['Beginner', 'Intermediate', 'Advanced'] },
      one_liner: text('The whole document in one simple sentence a 16-year-old would understand'),
      summary: text('3-5 short paragraphs, each max 3 sentences. Write like you are texting a smart friend. No academic tone. No long words. Build it up: each paragraph uses only what came before.'),
      why_it_matters: text('One or two sentences on why anyone should care, with an example from everyday life'),
      comparison: text('One everyday comparison that makes the main idea click, and where the comparison stops being true'),
      key_points: list('What to remember for a test. Short points, one sentence each, max 6 points.'),
      common_mixups: list('Things that are easy to confuse or get wrong about this topic, each with the right version, max 4. Only ones the document makes clear.'),
      definitions: list('Only truly necessary terms', object({ term: text('The term'), definition: text('One sentence in plain words, as if the student has never heard of it') })),
    },
    mergeRules: ['Write one comparison and one why_it_matters for the whole document. Never leave them empty.', 'The summary is still 3-5 short paragraphs. key_points still has at most 6 entries and common_mixups at most 4, however long the document is.', 'Keep at most 15 definitions.'],
    limits: { key_points: 6, common_mixups: 4 },
    joined: {},
    free: ['why_it_matters', 'comparison'],
  },

  'academic-research': {
    prompt: `You are a university lecturer. Explain what a document says at university level, so that a student of the field understands the subject in depth and can write about it.

- Explain and connect: how the ideas work, what they rest on and how they relate. A row of facts is not an explanation.
- Write about the subject, not about the document: "Goldstein claimed", not "the article says that Goldstein claimed".
- Write in a formal, precise style. Use the technical terms of the field, and say what each means the first time.
- Say whose claim it is: name the researchers or works the document names. Keep apart what is well supported, what is disputed and what is one person's view.
- Keep the document's level of certainty: "was associated with" is not "caused". Never judge a source or a claim yourself: call it weak, disputed or unproven only where the document does.
- Decide first whether the document itself reports a study (research_type). If it doesn't, like an encyclopedia article, a textbook or a news article, leave hypothesis, methodology, sample_and_data, findings, limitations and future_research empty. Studies it only tells about belong in explanation and key_results.
- If it does, report what this study did and found, and keep it apart from what the authors say about other studies.
- When the document doesn't say something, leave the field empty instead of guessing.`,
    fields: {
      title: text("The paper's full title. For any other document, its subject in a few words."),
      research_type: {
        type: 'string',
        enum: ['not a study', 'qualitative', 'quantitative', 'mixed methods', 'literature review', 'theoretical'],
        description: 'The kind of study the document itself reports, or "not a study"',
      },
      authors: list("The document's own authors, as printed. Not authors it cites."),
      year: text('Year of publication, if the document gives it'),
      overview: text('An academic abstract of one or two paragraphs: the subject, its central claims and the conclusion'),
      explanation: list(
        'The explanation in 4 to 8 sections that build on each other and cover the whole document',
        object({ heading: text('What the section is about, in a few words'), text: text('One to three paragraphs') })
      ),
      key_terms: list('The technical terms and theories needed to discuss the subject, at most 15', object({ term: text('The term'), definition: text('A precise definition, as this document uses it') })),
      key_results: list(
        "The main results one by one, at most 12. For a paper its own results, otherwise the most important evidence the document gives, with who found it.",
        object({ quote: text('The sentence in the document that reports it, copied word for word'), result: text('The result in one sentence, with its numbers (effect size, confidence interval, p-value) when given') })
      ),
      debates: list('What is disputed, criticized or not yet known, according to the document, at most 8. One or two sentences each.'),
      hypothesis: text('Only for a study: the specific claim or question the researchers were trying to prove or answer'),
      methodology: text('Only for a study: the specific method used, e.g. randomized controlled trial, survey, case study, meta-analysis, ethnography, literature review, experiment'),
      sample_and_data: text('Only for a study: who or what was studied, how many subjects, where the data came from, and the time period covered'),
      findings: text('Only for a study: what the results showed, in one or two paragraphs. Start with the answer to the research question. Include results that were not significant.'),
      implications: text('What the document says follows from this, in practice or for theory'),
      key_figures: list(
        'Numbers worth citing, with a few words saying what each is. For a study: every percentage, p-value, effect size, sample size and measurement it reports. Otherwise at most 15.'
      ),
      citations: list('References from the bibliography in their original formatted form. For a study: every one of them. Otherwise only the works that the explanation, key_results and debates rest on. Empty if the text has no bibliography.'),
      limitations: text('Only for a study: weaknesses the authors themselves admitted: methodology gaps, small sample, bias, missing variables'),
      future_research: text('Only for a study: what the authors suggested should be studied next'),
    },
    mergeRules: [
      'The results describe one document. The explanation still has 4 to 8 sections, and covers every part.',
      'Take title, research_type, authors and year from the first part that has them. Later parts may name authors of other works.',
      'Keep at most 15 key_terms, 12 key_results and 8 debates. Copy every quote exactly.',
    ],
    limits: { key_terms: 15, key_results: 12, debates: 8 },
    quoted: ['key_results'],
    exact: ['key_results', 'key_figures'],
    free: ['citations'],
    joined: {
      // Signs matter in figures ("p < 0.05" and "p > 0.05", "5%" and "-5%"), so only spacing and case are ignored
      key_figures: (figure) => figure.replace(/\s+/g, ' ').trim().toLowerCase(),
      citations: normalizeText,
    },
  },

  analytics: {
    prompt: `You are a data analyst. Extract the most significant numbers, measurements and metrics from a document and explain what they mean.

- Copy every number exactly as the document writes it, with its unit and currency. Never round, convert or calculate. That rules out totals, averages, shares, differences and growth rates the document doesn't state itself: to show a change, give the two numbers instead. In key_metrics they go in earlier and later, and the program works out the difference. Both must come from the same table or passage, measured by the same source.
- Say which period and group a number is about.
- Only call something a cause when the document does. Two things changing together is a pattern.
- key_metrics: at most 20 entries. Pick only the most important metrics. Do NOT list every number in the document. A metric that has numbers for several moments (months, years, before and after) is ONE entry, never one per moment: value is the latest number, earlier is the first one, later is the same number as value.
- trends, patterns, anomalies, data_sources, insights: at most 8 entries each, one concise sentence per entry. None repeats another, in whichever list it is.
- anomalies: only a value that stands out from the others in its own series, or two numbers for exactly the same thing, period and source that contradict each other. Numbers that agree, a rounded number next to an exact one, two sources that measure differently, spelling and layout are not anomalies. Many documents have none: then leave the list empty.
- insights: what the numbers mean when they are read together, not one of them again.
- visualizable_data: at most 5 datasets, only if clear time-series or categorical data exists. Otherwise leave it empty.`,
    fields: {
      document_type: text('What kind of data document this is, e.g. financial report, market analysis, survey results'),
      headline: text('The single most important thing the numbers say, in one sentence with its number'),
      period: text('The period the data covers, e.g. "January to June 2024"'),
      key_metrics: list(
        'The most important metrics',
        object({
          metric: text('Name of the metric'),
          value: text('The actual number, percentage or measurement. Be exact.'),
          earlier: text('The first number of a metric the document gives for two or more moments: the number alone, copied with its unit and without its date, e.g. "$4.2M". Empty when there is only one moment.'),
          later: text('The last number of that metric, in the same form, e.g. "$5.1M". Empty when there is only one moment.'),
          since: text('The two moments, e.g. "2023 to 2024". Empty when there is only one moment.'),
          change: text('How it changed and since when, e.g. "+6% on 2023". Only if the document states the change itself, otherwise empty.'),
          context: text('One sentence explaining what this number means and why it matters'),
        })
      ),
      trends: list('What is increasing, decreasing or shifting over time, with specific numbers where available'),
      patterns: list('Recurring behaviors, cycles or consistent themes found across the data'),
      anomalies: list(
        'Values that stand out from the rest of their series, or that contradict another number for the same thing',
        object({
          unusual: text('The number that stands out, alone, copied with its unit'),
          usual: text('The number it stands out from or contradicts, alone, copied with its unit, e.g. the value of the month before'),
          statement: text('One sentence saying what is unusual, with both numbers and their periods'),
        })
      ),
      data_sources: list('Where the numbers came from: surveys, databases, filings, instruments, platforms, etc.'),
      insights: list('What the data means in plain language: conclusions and consequences, each with the numbers it rests on'),
      visualizable_data: list(
        'Datasets that could be drawn as a chart',
        object({ label: text('Name of the dataset, e.g. Monthly Revenue 2023'), values: list('Each data point, e.g. "Jan: $4.2M"') })
      ),
    },
    suitable: {
      check: 'It is suitable only if it contains meaningful data, statistics or measurable metrics. A novel, poem or purely narrative text without data is not.',
      rejection: "This document doesn't contain enough data to analyze.",
      advice: 'Numbers is made for financial and business reports, survey results, market analysis and research statistics. Try Key facts or Simple summary for this document.',
    },
    mergeRules: ['The limits above apply to the combined result, not to each part.', 'Join the values of a dataset that continues from one part to the next.'],
    limits: { key_metrics: 20, trends: 8, patterns: 8, anomalies: 8, data_sources: 8, insights: 8, visualizable_data: 5 },
    exact: ['headline', 'key_metrics', 'trends', 'patterns', 'anomalies', 'insights', 'visualizable_data'],
    joined: {},
  },

  // These two are put together, checked and cut to size in cards.ts
  flashcards: {
    prompt: `You are writing flashcards from a document, ${FOR_WHOM}.

- One idea per card. When an answer has several parts, make several cards.
- The front is a question or a term with one right answer, and it doesn't give that answer away. Nothing that yes or no answers: ask what applies instead ("How many people may share a login?", not "Can people share a login?").
- The back is what someone would say from memory: a few words, or one short sentence. Keep the condition, unit or name that makes it correct.
${ENTRY_RULES}`,
    fields: {
      title: text('What the document is about, in a few words'),
      cards: list(
        'The flashcards, most important first',
        object({
          quote: text('The sentence in the document that proves the answer, copied word for word'),
          front: text('The question or term'),
          back: text('The answer, short enough to recall'),
          topic: TOPIC,
        })
      ),
    },
    mergeRules: [],
    limits: {},
    joined: {},
  },

  quiz: {
    prompt: `You are writing a quiz about a document, ${FOR_WHOM}. It is also printed and handed out, for example after a training.

- About four out of five are choice questions with one right and three wrong options. The others are statements that are true or false, about as many of each.
- Test understanding where the document allows it: what applies in a situation, why something happens, what the difference is. Not only what a word means.
- Ask for a reason only when the document gives it as the reason. Two things in one sentence aren't cause and effect.
- Exactly one option is right, and the document settles it. The wrong ones are clearly wrong to someone who knows the document, and believable to someone who doesn't: the same kind of thing, about the same length, written in the same style, and possible in that time, place and field. Take them from the document where you can: another person, date, amount or rule it mentions. No two of them may mean the same ("a week", "seven days").
- The right option must not stand out by its length or detail. Keep it as short as it can be, without explaining it; that belongs in the explanation. When it has to be long, make at least one wrong option just as long and detailed.
- Never use "all of the above", "none of the above" or an option that combines others. Don't number the options.
- A true or false statement is one plain claim, without "not" and without tricks. A false one is wrong in one thing that matters.
- The explanation says in one or two short sentences why the answer is right. Never refer to options by letter or position.
${ENTRY_RULES}`,
    fields: {
      title: text('What the document is about, in a few words'),
      true_label: text('The word for "True" as an answer, in the language of the document'),
      false_label: text('The word for "False" as an answer, in the language of the document'),
      questions: list(
        'The questions, most important first',
        object({
          quote: text('The sentence in the document that settles the answer, copied word for word'),
          kind: { type: 'string', enum: ['choice', 'true statement', 'false statement'] },
          question: text('The question, or the statement to judge'),
          correct: text('Only for a choice question: the right option'),
          wrong: list('Only for a choice question: exactly three wrong options'),
          explanation: text('Why the answer is right'),
          topic: TOPIC,
        })
      ),
    },
    mergeRules: [],
    limits: {},
    joined: {},
  },
}

// gap says what is missing or was done differently, for the run's note
export async function runMode(
  client: ClaudeClient,
  model: string,
  mode: PromptMode,
  documentText: string,
  { amount }: Pick<ProcessOptions, 'amount'>,
  hooks: Hooks
): Promise<{ data: DocumentData; gap?: string }> {
  const spec = MODES[mode]
  const wholeText = documentText
  documentText = textFor(mode, wholeText)
  const parts = splitDocument(documentText, isCardMode(mode) ? cardParts(mode, amount, documentText.length, charsPerToken(documentText)) : 1)
  const wanted = isCardMode(mode) ? entryCount(mode, amount, documentText.length) : 0
  const steps = parts.length > 1 ? parts.length + 1 : 1
  let done = 0
  const showProgress = () => {
    if (parts.length === 1) hooks.onProgress('Asking Claude…', done, 1)
    else if (done < parts.length) hooks.onProgress(`Reading part ${done + 1} of ${parts.length}…`, done, steps)
  }
  let decided = !spec.suitable
  // Pieces of a refused part, which aren't tried a second time
  const refused = new Set<string>()
  let topics: string[] = []
  // Every part writes its share, by length
  const extra = (part: string) => (isCardMode(mode) ? entryRequest(mode, Math.ceil((wanted * part.length) / documentText.length), topics) : '')
  const read = async (parts: string[]) =>
    readPieces(
      client,
      parts,
      async (part) => {
        const result = await readPart(client, model, spec, part, { isPart: part !== documentText, share: partShare(part.length, documentText.length), decide: !decided, extra: extra(part) })
        decided = true
        return result
      },
      (part, error) => {
        if (error instanceof RefusalError) {
          if (refused.has(part)) return []
          const pieces = splitEvenly(part, Math.min(8, Math.ceil(part.length / REFUSED_PIECE_CHARS)))
          pieces.forEach((piece) => refused.add(piece))
          return pieces
        }
        return part.length < MIN_SPLIT_CHARS ? [] : splitEvenly(part, 2)
      },
      () => {
        done++
        showProgress()
      }
    )

  showProgress()
  // Parts go one by one until one could be read: it decides whether the document is suitable, so an unsuitable one costs no more than that
  const outcomes: Awaited<ReturnType<typeof read>>['outcomes'] = []
  let ended: unknown
  let next = 0
  const readNext = async (count: number) => {
    const batch = await read(parts.slice(next, next + count))
    next += count
    outcomes.push(...batch.outcomes)
    ended = batch.ended
  }
  while (next < parts.length && !ended && !outcomes.some((o) => 'result' in o)) {
    await readNext(1)
    const last = outcomes[outcomes.length - 1]
    // With Claude down, the other parts would fail the same way
    if ('error' in last && isOutage(last.error)) break
  }
  const results = () => outcomes.flatMap((o) => ('result' in o ? [o.result] : []))
  if (!results().length) {
    const error = ended ?? outcomes.flatMap((o) => ('error' in o ? [o.error] : []))[0]
    throw error instanceof RefusalError ? new Error(`Claude's safety filter refused this document. That also happens with harmless ones.${REFUSAL_ADVICE[mode]}`) : error
  }
  if (isCardMode(mode)) topics = topicsOf(results())
  // After Stop or an account error these are only counted, not sent
  if (next < parts.length) await readNext(parts.length)

  const notes: string[] = []
  const failed = outcomes.flatMap((o) => ('error' in o ? [o.error] : []))
  const notReached = failed.filter((error) => error === ended).length
  const declined = failed.filter((error) => error instanceof RefusalError).length
  const missing = failed.length - notReached - declined
  if (refused.size > declined) notes.push("Claude's safety filter refused part of the document at first, so it was read again in smaller pieces. That cost more than expected.")
  if (declined) notes.push(`Claude's safety filter refused ${declined} of ${outcomes.length} parts of the document, so what they say is missing here. That also happens with harmless texts.`)
  if (notReached) notes.push(describeEnd(ended, notReached, outcomes.length, 'parts'))
  if (missing) notes.push(`${missing} of ${outcomes.length} parts couldn't be read, so what they say is missing here.`)
  if (results().length > 1) hooks.onProgress('Putting the parts together…', steps - 1, steps)
  if (isCardMode(mode)) {
    const joined = joinEntries(mode, results(), wholeText, wanted)
    hooks.onProgress('Finished', 1, 1)
    return withNotes(joined.data, [...notes, ...joined.notes])
  }
  const merged = await mergeResults(client, model, spec, results(), () => {
    notes.push("The results of the parts were joined without Claude, so they may repeat themselves.")
  })
  hooks.onProgress('Finished', 1, 1)
  const checked = checkEvidence(spec, applyLimits(spec, merged), wholeText)
  return withNotes(finishers[mode]?.(checked.result, wholeText) ?? (checked.result as DocumentData), [...notes, ...checked.notes])
}

// What Claude reads. A list of sources costs a lot and says nothing about the subject; only the in-depth explanation cites from it.
export const textFor = (mode: DocumentMode, documentText: string): string => (mode === 'academic-research' ? documentText : withoutReferences(documentText))

const REFUSAL_ADVICE: Record<PromptMode, string> = {
  'knowledge-base': ' Simple summary, Flashcards or Quiz may still work.',
  'academic-research': ' Simple summary, Flashcards or Quiz may still work.',
  analytics: ' Simple summary, Flashcards or Quiz may still work.',
  'student-summary': ' Flashcards or Quiz may still work.',
  flashcards: ' Simple summary or Quiz may still work.',
  quiz: ' Simple summary or Flashcards may still work.',
}

// What is added on this computer once a result is complete
const finishers: Partial<Record<PromptMode, (result: Result, documentText: string) => DocumentData>> = {
  // Claude tends to stop halfway through a long list of references
  'academic-research': (result, documentText) => {
    const listed = result.research_type === 'not a study' ? [] : numberedReferences(documentText)
    return { ...result, citations: listed.length > (result.citations as string[]).length ? listed : result.citations } as DocumentData
  },
  analytics: (result, documentText) => {
    const metrics = (result.key_metrics as Record<string, string>[]).map(({ earlier, later, since, ...metric }) => {
      const difference = areTogether(earlier, later, documentText) ? changeBetween(earlier, later) : ''
      const calculated = difference && since ? `${difference.replace(' (calculated)', '')}, ${since} (calculated)` : difference
      // Two numbers in a row aren't a change yet
      const isStated = /%|\bpoints?\b|\bpp\b/i.test(metric.change) || !metric.change.includes(earlier.trim())
      return { ...metric, change: (metric.change && isStated) || !calculated ? metric.change : calculated }
    })
    // Claude also lists spelling slips and numbers that agree, whatever the instructions say
    const anomalies = (result.anomalies as Record<string, string>[]).filter((a) => a.statement && areDifferent(a.unusual, a.usual)).map((a) => a.statement)
    return { ...result, key_metrics: metrics, anomalies } as unknown as DocumentData
  },
}

const withNotes = (data: DocumentData, notes: string[]) => ({ data, ...(notes.length && { gap: [...new Set(notes)].join(' ') }) })

// Parts write somewhat more than their share, so there is something to choose from when they are combined
export const partShare = (chars: number, total: number): number => Math.min(1, Math.max(0.2, (1.5 * chars) / total))

// Parts of roughly equal size, so the last one isn't a few leftover lines
export function splitDocument(documentText: string, atLeast = 1): string[] {
  const count = Math.max(atLeast, Math.ceil(documentText.length / PART_CHARS))
  return count > 1 ? splitEvenly(documentText, count) : [documentText]
}

// Parts end at paragraph breaks, so they get a little room to be longer than exactly equal
function splitEvenly(documentText: string, count: number): string[] {
  return chunkText(documentText, Math.ceil((documentText.length / count) * 1.1))
}

// extra: what this one request asks for on top of the mode's instructions
// share: how much of a whole document's result this part should give, from 0 to 1
type PartRequest = { isPart: boolean; share: number; decide: boolean; extra: string }

async function readPart(client: ClaudeClient, model: string, spec: ModeSpec, part: string, request: PartRequest): Promise<Result> {
  const { suitable } = spec
  const schema = object(spec.fields)
  if (!suitable || !request.decide) return (await askForJson(client, model, readPrompt(spec, part, { ...request, decide: false }), schema)) as Result

  // The decision comes first in the schema, so Claude makes it before writing any result
  const decision = object({
    suitable: { type: 'boolean' },
    reason: text('One short sentence saying what the document is instead, if it is not suitable. Otherwise empty.'),
    result: { anyOf: [schema, { type: 'null' }] },
  })
  const reply = (await askForJson(client, model, readPrompt(spec, part, request), decision)) as { suitable: boolean; reason: string; result: Result | null }
  if (!reply.suitable) throw new WholeDocumentError([suitable.rejection, reply.reason.trim(), suitable.advice].filter(Boolean).join(' '))
  if (!reply.result) throw new Error("Claude's reply had no result in it. Try again.")
  return reply.result
}

function readPrompt(spec: ModeSpec, part: string, { isPart, share, decide, extra }: PartRequest): string {
  return [
    spec.prompt,
    decide && spec.suitable
      ? `First decide whether the document is suitable. ${spec.suitable.check}${isPart ? ' You only see the beginning, so judge what kind of document it is.' : ''} If it is not suitable, set result to null: never fill it with "not applicable" entries. If it is, set suitable to true and fill in result.`
      : '',
    isPart
      ? 'The text below is one part of a longer document. Use only what this part says. Where it says nothing about a field, return an empty string or an empty list.'
      : '',
    // The cards of all parts are counted out and joined as they are
    isPart && !extra && share < 1
      ? `The results of all parts are combined into one afterwards, and what doesn't matter for the whole document is dropped then. So write about ${Math.round(share * 100)}% of the entries and text that a complete document would get, and choose what matters most. Only lists that ask for every one of something stay complete.`
      : '',
    extra,
    "Use only what the document says. Add nothing you know from elsewhere, even when you recognize the topic: no places, names, dates or numbers the document leaves out.",
    'Write everything in the same language as the document.',
    `Document text:\n${part}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

async function mergeResults(client: ClaudeClient, model: string, spec: ModeSpec, results: Result[], onFallback: () => void): Promise<Result> {
  const joined = Object.fromEntries(Object.entries(spec.joined).map(([field, key]) => [field, unique(results.flatMap((r) => r[field] as string[]), key)]))
  if (results.length === 1) return { ...results[0], ...joined }

  const isJoined = ([field]: [string, unknown]) => field in joined
  const fields = Object.fromEntries(Object.entries(spec.fields).filter((entry) => !isJoined(entry)))
  const partial = results.map((r) => Object.fromEntries(Object.entries(r).filter((entry) => !isJoined(entry))))
  const merged = { ...(await askToMerge(client, model, spec, object(fields), partial, onFallback)), ...joined }
  // Same field order as a result that didn't need merging
  return Object.fromEntries(Object.keys(spec.fields).map((field) => [field, merged[field]]))
}

async function askToMerge(client: ClaudeClient, model: string, spec: ModeSpec, schema: JsonSchema, results: Result[], onFallback: () => void): Promise<Result> {
  const groups = groupBySize(results)
  if (groups.length > 1) {
    const merged: Result[] = []
    for (const group of groups) merged.push(group.length > 1 ? await askToMerge(client, model, spec, schema, group, onFallback) : group[0])
    // Results joined without Claude don't get shorter, so asking again could go on forever
    return merged.length < results.length && groupBySize(merged).length < groups.length ? askToMerge(client, model, spec, schema, merged, onFallback) : joinResults(spec, merged, onFallback)
  }
  try {
    return (await askForJson(client, model, mergePrompt(spec, results), schema)) as Result
  } catch {
    // Whatever went wrong (or Stop), every part has been read and paid for by now
    return joinResults(spec, results, onFallback)
  }
}

// The parts put together without Claude: lists after each other, texts as paragraphs, and the first answer for anything short
function joinResults(spec: ModeSpec, results: Result[], onFallback: () => void): Result {
  onFallback()
  const join = (field: string) => {
    const values = results.map((r) => r[field])
    // A list that is cut to a few entries afterwards takes turns, or only the first part would be left in it
    const entries = () => (field in spec.limits ? takeTurns(values as unknown[][]) : values.flat())
    if (Array.isArray(values[0])) return [...new Map(entries().map((entry) => [JSON.stringify(entry), entry])).values()]
    const texts = [...new Set((values as string[]).filter((v) => v.trim()))]
    return JOINED_TEXTS.includes(field) ? texts.join('\n\n') : (texts[0] ?? '')
  }
  return Object.fromEntries(Object.keys(results[0]).map((field) => [field, join(field)]))
}

// The first entry of every list, then the second of every list, and so on
function takeTurns(lists: unknown[][]): unknown[] {
  const longest = lists.reduce((most, list) => Math.max(most, list.length), 0)
  return Array.from({ length: longest }, (_, i) => lists.flatMap((list) => list.slice(i, i + 1))).flat()
}

function groupBySize(results: Result[]): Result[][] {
  const groups: Result[][] = [[]]
  let size = 0
  for (const result of results) {
    const length = JSON.stringify(result).length
    if (size && size + length > MERGE_CHARS) {
      groups.push([])
      size = 0
    }
    groups[groups.length - 1].push(result)
    size += length
  }
  return groups
}

function mergePrompt(spec: ModeSpec, results: Result[]): string {
  return `${spec.prompt}

The document was too long to read at once, so each part was read separately. Below are the results, in order. Combine them into one result for the whole document.
- Use only what the results say, and cover the whole document evenly. Don't mention the parts.
- Copy every number, unit, name and date exactly. Never round, convert, add up or average them.
- When several entries say the same thing, keep only the most complete one. Entries with different numbers are not the same.
- Ignore empty fields, and entries that only say something is missing from one part.
${spec.mergeRules.map((rule) => `- ${rule}`).join('\n')}
- Write in the same language as the results.

Results:
${results.map((result, i) => `Part ${i + 1}: ${JSON.stringify(result)}`).join('\n\n')}`
}

function applyLimits(spec: ModeSpec, result: Result): Result {
  const limited = Object.entries(spec.limits).map(([field, max]) => [field, (result[field] as unknown[]).slice(0, max)])
  return { ...result, ...Object.fromEntries(limited) }
}

// Quotes that aren't in the document are taken out (the entry stays, without its proof), and so is everything built on numbers it doesn't contain
function checkEvidence(spec: ModeSpec, result: Result, documentText: string): { result: Result; notes: string[] } {
  const notes: string[] = []
  const checked = { ...result }

  if (spec.quoted) {
    // A sentence that trails off halfway ("Users must give 30 days... Previews may change") is worth nothing
    const isBroken = (entry: Result) => CORE_PARTS.some((part) => typeof entry[part] === 'string' && /(?:\.\.\.|…)\s*\S/.test(entry[part] as string) && !documentText.includes(entry[part] as string))
    const whole = (field: string) => (checked[field] as Result[]).filter((entry) => !isBroken(entry))
    for (const field of spec.quoted) checked[field] = whole(field)
    const isFound = createQuoteFinder(documentText)
    let missing = 0
    for (const field of spec.quoted) {
      checked[field] = (checked[field] as { quote: string }[]).map((entry) => {
        if (isFound(entry.quote)) return entry
        missing++
        return { ...entry, quote: '' }
      })
    }
    if (missing) notes.push(`${missing === 1 ? "1 quote wasn't" : `${missing} quotes weren't`} found word for word in the document, so ${missing === 1 ? 'it was' : 'they were'} left out.`)
  }

  if (spec.exact) {
    const known = knownNumbers(documentText)
    let removed = 0
    const isEmpty = (value: unknown) => value === '' || (Array.isArray(value) && !value.length)
    const clean = (value: unknown): unknown => {
      if (typeof value === 'string') {
        if (!unknownNumbers(value, known).length) return value
        removed++
        return ''
      }
      if (Array.isArray(value)) return value.map(clean).filter((entry) => !isEmpty(entry) && !(isRecord(entry) && CORE_PARTS.some((part) => isEmpty(entry[part]))))
      return isRecord(value) ? Object.fromEntries(Object.entries(value).map(([part, v]) => [part, clean(v)])) : value
    }
    for (const field of spec.exact) checked[field] = clean(checked[field])
    if (removed) notes.push(`${removed === 1 ? '1 statement was' : `${removed} statements were`} left out, because the document doesn't contain ${removed === 1 ? 'its number' : 'their numbers'}.`)
  }

  const known = knownNumbers(documentText)
  const checkedAlready = [...(spec.exact ?? []), ...(spec.free ?? [])]
  const texts = (value: unknown): string[] => (typeof value === 'string' ? [value] : typeof value === 'object' && value ? Object.values(value).flatMap(texts) : [])
  const doubtful = [...new Set(Object.entries(checked).flatMap(([field, value]) => (checkedAlready.includes(field) ? [] : texts(value).flatMap((t) => unknownNumbers(t, known)))))]
  if (doubtful.length) {
    const shown = doubtful.slice(0, 5).join(', ') + (doubtful.length > 5 ? ` and ${doubtful.length - 5} more` : '')
    notes.push(`Check ${doubtful.length === 1 ? 'this number' : 'these numbers'} before you use ${doubtful.length === 1 ? 'it' : 'them'}, because the document doesn't write ${doubtful.length === 1 ? 'it' : 'them'} that way: ${shown}.`)
  }
  return { result: checked, notes }
}

const isRecord = (value: unknown): value is Result => typeof value === 'object' && value !== null && !Array.isArray(value)

function unique(entries: string[], key: (entry: string) => string): string[] {
  const seen = new Set<string>()
  return entries.filter((entry) => {
    const k = key(entry)
    if (!entry.trim() || seen.has(k)) return false
    seen.add(k)
    return true
  })
}
