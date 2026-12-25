// One made-up report and what Cipher would make of it. Every example on the site comes from here.
import type { AcademicResearch, Analytics, CleanText, DocumentData, DocumentMode, Flashcards, KnowledgeBase, Quiz, StudentSummary } from '../../electron/types'

export const TITLE = 'City bikes, one year on'

const REPORT = `# City bikes, one year on

## 1. Use of the bikes

In the first year, residents made far more trips than planned. A total of 2.1 million trips was recorded between March and February. The plan had expected 1 million. The trips grew every season: 380,000 in spring, 520,000 in summer, 560,000 in autumn and 640,000 in winter. Most trips began within 300 metres of a station and lasted less than 12 minutes.

The bikes are busiest on weekday mornings. By nine o'clock, a third of the racks are empty, because most people ride from home to the station at the same time.

## 2. The last mile

The distance between home and public transport is often too long to walk and too short to drive. Planners call this the last-mile problem. Demand follows the train timetable and not the weather: on rainy days, the number of trips fell by only 8 percent.

## 3. Bikes and docking stations

The city started with 1,650 bikes and now has 1,850. A docking station is a rack where bikes are locked and picked up. There are 140 docking stations, and 22 of them were added after the summer.

## 4. Costs

Repairs cost 310,000 euros, less than the 400,000 euros that had been set aside, because fewer bikes were damaged. Moving bikes between stations cost 520,000 euros and was the largest single expense.

## 5. What comes next

The city will test a small reward for people who leave their bike at an empty station. It will also add 200 bikes near the two busiest train stations before next spring.`

export const SOURCE_TEXT = REPORT.replace(/^#+ /gm, '')

const TRIPS = 'A total of 2.1 million trips was recorded between March and February.'
const EMPTY = "By nine o'clock, a third of the racks are empty, because most people ride from home to the station at the same time."
const LAST_MILE = 'The distance between home and public transport is often too long to walk and too short to drive.'
const WEATHER = 'Demand follows the train timetable and not the weather: on rainy days, the number of trips fell by only 8 percent.'
const MOVING = 'Moving bikes between stations cost 520,000 euros and was the largest single expense.'
const REPAIRS = 'Repairs cost 310,000 euros, less than the 400,000 euros that had been set aside, because fewer bikes were damaged.'
const REWARD = 'The city will test a small reward for people who leave their bike at an empty station.'
const FLEET = 'The city started with 1,650 bikes and now has 1,850.'
const DOCK = 'A docking station is a rack where bikes are locked and picked up.'

const summary: StudentSummary = {
  title: TITLE,
  difficulty_level: 'Beginner',
  one_liner: 'People use the shared bikes twice as much as planned, mostly to get to the train.',
  summary:
    'In the first year, people made 2.1 million trips on the city bikes. The plan had expected 1 million.\n\nMost trips are short. People ride from home to the station in the morning. That is good news for the city, but it leaves a third of the racks empty by nine.',
  why_it_matters: 'If the bikes keep running out in the morning, people will stop counting on them. The city now has to move bikes around, and that is its biggest cost.',
  comparison: 'Think of umbrellas by the door on a rainy day: there are plenty at home, but at the moment everyone leaves, they are all gone. It differs in one way, because the bikes come back in the evening.',
  key_points: ['People made 2.1 million trips, about twice as many as planned.', 'Most trips lasted less than 12 minutes.', 'A third of the racks are empty by nine in the morning.', 'Moving bikes around costs more than repairing them.'],
  common_mixups: ['The bikes are not mainly for good weather: on rainy days there were only 8 percent fewer trips.'],
  definitions: [
    { term: 'Docking station', definition: 'A rack where bikes are locked and picked up.' },
    { term: 'Last mile', definition: 'The short distance between home and public transport.' },
  ],
}

const flashcards: Flashcards = {
  title: TITLE,
  cards: [
    { front: 'How many trips were made in the first year?', back: '2.1 million', topic: 'Use', quote: TRIPS },
    { front: 'Why are a third of the racks empty by nine?', back: 'Most people ride from home to the station at the same time.', topic: 'Use', quote: EMPTY },
    { front: 'What is the last-mile problem?', back: 'Home and public transport are often too far apart to walk and too close to drive.', topic: 'Last mile', quote: LAST_MILE },
    { front: 'What does demand for the bikes follow?', back: 'The train timetable, not the weather', topic: 'Last mile', quote: WEATHER },
    { front: 'What is a docking station?', back: 'A rack where bikes are locked and picked up', topic: 'Bikes', quote: DOCK },
    { front: 'What was the largest single expense?', back: 'Moving bikes between stations, 520,000 euros', topic: 'Costs', quote: MOVING },
    { front: 'Why did repairs cost less than expected?', back: 'Fewer bikes were damaged.', topic: 'Costs', quote: REPAIRS },
    { front: 'What will the city test to fill empty stations?', back: 'A small reward for leaving a bike there', topic: 'Next steps', quote: REWARD },
  ],
}

const quiz: Quiz = {
  title: TITLE,
  questions: [
    { question: 'How many trips had the plan expected?', options: ['500,000', '1 million', '2.1 million', '3 million'], answer: 1, explanation: 'The real number, 2.1 million, was about twice as high.', topic: 'Use', quote: 'The plan had expected 1 million.' },
    { question: 'When are the bikes busiest?', options: ['Weekday mornings', 'Saturday afternoons', 'Late evenings', 'Public holidays'], answer: 0, explanation: 'Most people ride to the station on their way to work.', topic: 'Use', quote: 'The bikes are busiest on weekday mornings.' },
    { question: 'What cost the city the most?', options: ['Repairing damaged bikes', 'Building new stations', 'Buying more bikes', 'Moving bikes between stations'], answer: 3, explanation: 'It cost 520,000 euros, more than the repairs.', topic: 'Costs', quote: MOVING },
    { question: 'How much did rain reduce the number of trips?', options: ['By 8 percent', 'By a third', 'By half', 'Not at all'], answer: 0, explanation: 'Demand follows the trains, so the weather matters little.', topic: 'Last mile', quote: WEATHER },
    { question: 'The repairs cost more than the city had set aside.', options: ['True', 'False'], answer: 1, explanation: 'They cost 310,000 euros of the 400,000 set aside.', topic: 'Costs', quote: REPAIRS },
    { question: 'The city plans to add bikes near the busiest train stations.', options: ['True', 'False'], answer: 0, explanation: 'It will add 200 bikes before next spring.', topic: 'Next steps', quote: 'It will also add 200 bikes near the two busiest train stations before next spring.' },
  ],
}

const indepth: AcademicResearch = {
  title: TITLE,
  research_type: 'City report',
  authors: [],
  year: '',
  overview: 'The report describes the first year of a bike-sharing system whose use was about double the forecast. Its central finding is that the bikes work as a feeder to the railway, which explains both their success and their main operating problem.',
  explanation: [
    { heading: 'Why the trips are so short', text: 'The distance between home and public transport is often too long to walk and too short to drive. This last-mile problem is where shared bikes compete best, and trips of less than 12 minutes fit that role.' },
    { heading: 'Why success empties the racks', text: 'Commuters travel in the same direction at the same time. By nine in the morning a third of the racks are empty. The system then has to be rebalanced, and moving bikes became the largest single expense.' },
    { heading: 'Why the weather matters so little', text: 'A leisure service would lose many trips on rainy days. Here the loss was 8 percent, which supports the view that most trips are part of a commute.' },
  ],
  key_terms: [
    { term: 'Last-mile problem', definition: 'The gap between home and public transport that is too long to walk and too short to drive.' },
    { term: 'Rebalancing', definition: 'Moving bikes from full stations to empty ones.' },
  ],
  key_results: [
    { result: 'Trips reached 2.1 million, about twice the forecast.', quote: TRIPS },
    { result: 'Rain lowered the number of trips by only 8 percent.', quote: WEATHER },
  ],
  debates: ['Whether a small reward changes where people leave their bikes is still open. The city plans to test it.'],
  hypothesis: '',
  methodology: '',
  sample_and_data: '',
  findings: '',
  implications: '',
  key_figures: [],
  citations: [],
  limitations: '',
  future_research: '',
}

const facts: KnowledgeBase = {
  main_topic: TITLE,
  summary: 'First-year results of a city bike-sharing system: use, stations, costs and plans.',
  key_facts: [
    { fact: 'People made 2.1 million trips between March and February.', quote: TRIPS },
    { fact: 'A third of the racks are empty by nine in the morning.', quote: EMPTY },
    { fact: 'The number of bikes grew from 1,650 to 1,850.', quote: FLEET },
    { fact: 'Moving bikes cost 520,000 euros, the largest single expense.', quote: MOVING },
    { fact: 'Repairs cost 310,000 euros of the 400,000 set aside.', quote: REPAIRS },
  ],
  key_concepts: [
    { term: 'Docking station', definition: 'A rack where bikes are locked and picked up.' },
    { term: 'Last-mile problem', definition: 'Home and public transport are too far apart to walk and too close to drive.' },
  ],
  entities: [{ name: 'The city', type: 'Organisation', role: 'Runs the bikes and pays for them' }],
  connections_to_other_topics: ['Public transport planning', 'Commuting'],
  questions_raised: ['Will a small reward fill the empty stations?', 'Are 200 more bikes enough for the two busiest stations?'],
}

const numbers: Analytics = {
  document_type: 'City report',
  headline: 'The bikes were used about twice as much as planned, with 2.1 million trips in the first year.',
  period: 'March to February',
  key_metrics: [
    { metric: 'Trips', value: '2.1 million', change: '', context: 'The plan had expected 1 million.' },
    { metric: 'Bikes', value: '1,850', change: '+12.1%, start to now (calculated)', context: 'The city started with 1,650.' },
    { metric: 'Moving bikes', value: '520,000 euros', change: '', context: 'The largest single expense.' },
    { metric: 'Repairs', value: '310,000 euros', change: '', context: 'Below the 400,000 euros set aside.' },
  ],
  trends: ['Trips grew every season, from 380,000 in spring to 640,000 in winter.'],
  patterns: ['Use peaks on weekday mornings.'],
  anomalies: [],
  data_sources: [],
  insights: ['Moving bikes costs more than repairing them, so the empty racks are the most expensive problem.'],
  visualizable_data: [{ label: 'Trips per season', values: ['Spring: 380000', 'Summer: 520000', 'Autumn: 560000', 'Winter: 640000'] }],
}

const cleanText: CleanText = { title: TITLE, text: REPORT, words: REPORT.replace(/#/g, '').match(/\S+/g)!.length }

export const RESULTS: Record<DocumentMode, DocumentData> = {
  'student-summary': summary,
  flashcards,
  quiz,
  'academic-research': indepth,
  'knowledge-base': facts,
  analytics: numbers,
  'plain-text': cleanText,
}
