import type { Example, Exercise, LevelContent } from '../../../shared/content-schema.js'
import { formKindOf } from '../../../shared/forms/form-cards.js'
import type { Progress } from '../../../shared/progress.js'
import type { LanguageProfile } from '../../../shared/languages/profile.js'
import type { VoiceStatus } from '../voice/status.js'
import type { GenderLabel } from '../grade.js'
import { reviewLine } from '../review-line.js'
import { activityOf, activityStates } from '../today/activities.js'
import { standingsOf } from '../today/mistakes.js'
import type { PoolExercise } from '../today/pool.js'
import type { Turn } from '../today/run.js'
import { nextDay } from './training.js'

/** One mistake: the right form to remember and why, and the wrong answer that was given when it was stored ('' for the types where there is none worth showing: a match, a gender, a reading). */
export interface MistakeRow {
  readonly id: string
  readonly lessonId: string
  readonly line: string
  readonly explanation: string
  readonly wrong: string
  readonly exercise: Exercise
  /** When the wrong answer was given (ISO): the latest one is shown under the name of its topic. */
  readonly at: string
}

export interface Mistakes {
  /** The mistakes this phone can ask again, in the order of the content. */
  readonly rows: readonly MistakeRow[]
  /** The mistakes in exercises this phone cannot run (listening, speaking): counted, kept, never listed. */
  readonly blocked: number
}

/**
 * The learner's mistakes: the exercises whose last answer is wrong, by the same rule the daily review uses. Today's answers
 * count here at once (a mistake answered right a minute ago is already off the list), where the day's plan ignores them.
 */
export function mistakesOf(progress: Progress, pool: readonly PoolExercise[], day: string, voice: VoiceStatus, genderLabel: GenderLabel): Mistakes {
  const standings = standingsOf(progress, pool, nextDay(day))
  const cannot = new Set(activityStates(voice).filter((s) => s.reason !== null).map((s) => s.id))
  const wrong = pool.filter((p) => standings.get(p.exercise.id)?.mistake === true)
  const runnable = wrong.filter((p) => !cannot.has(activityOf(p.exercise)))
  const rows = runnable.map(
    (p): MistakeRow => ({ id: p.exercise.id, lessonId: p.lessonId, line: reviewLine(p.exercise, genderLabel), explanation: p.exercise.explanation, wrong: standings.get(p.exercise.id)?.wrong ?? '', exercise: p.exercise, at: standings.get(p.exercise.id)?.at ?? '' }),
  )
  return { rows, blocked: wrong.length - runnable.length }
}

/** What a mistake's lesson says about the grammar: its point and the short rule the lesson opens with. */
export interface LessonFacts {
  readonly grammarTag: string | null
  /** The grammar point written out, in the known language. */
  readonly grammar: string
  readonly rule: Rule
}

/** The rule of a lesson: its introduction and the examples that come with it. */
export interface Rule {
  readonly text: string
  readonly examples: readonly Example[]
}

/** Each lesson's grammar facts, by lesson id. */
export function lessonFactsOf(modules: readonly LevelContent[]): ReadonlyMap<string, LessonFacts> {
  const facts = new Map<string, LessonFacts>()
  for (const module of modules) {
    for (const unit of module.units) {
      for (const lesson of unit.lessons) facts.set(lesson.id, { grammarTag: lesson.grammarTag ?? null, grammar: lesson.grammar, rule: { text: lesson.intro.text, examples: lesson.intro.examples } })
    }
  }
  return facts
}

/** The names a topic that is not a grammar point of the course is shown under: UI strings, plus the articles of the learned language. */
export interface TopicNames {
  /** `Articoli: der, die, das`: the articles come from the language profile. */
  readonly articles: string
  readonly meaning: string
  readonly spelling: string
  /** The sentences to complete: a verb or an adjective and its preposition. */
  readonly sentences: string
  /** The forms of a word: a person, the perfect, a plural. */
  readonly forms: string
  /** A mistake with no topic at all. */
  readonly other: string
}

/** The articles of a language as its profile lists them, joined for a title (`der, die, das`); '' when it writes none. */
export const articleNamesOf = (profile: LanguageProfile): string => profile.genders.flatMap((g) => (g.article === null ? [] : [g.article])).join(', ')

export interface TopicContext {
  readonly lessons: ReadonlyMap<string, LessonFacts>
  /** The grammar spine's labels by tag (`content/<pair>/grammar.json`); empty when the pair has none or it could not be read. */
  readonly spine: ReadonlyMap<string, string>
  readonly names: TopicNames
}

export type TopicSection = 'grammar' | 'words'

/** The mistakes of one topic, the latest first. */
export interface MistakeTopic {
  /** Stable across renders: the topic screen is found again by it. */
  readonly key: string
  readonly section: TopicSection
  readonly name: string
  readonly rows: readonly MistakeRow[]
  /** The most recent mistake, shown under the name. */
  readonly latest: MistakeRow
  /** The rule box of a grammar topic, from the lesson that teaches it; null for the other topics. */
  readonly rule: Rule | null
}

export interface MistakeSections {
  readonly grammar: readonly MistakeTopic[]
  readonly words: readonly MistakeTopic[]
}

interface Placed {
  readonly key: string
  readonly section: TopicSection
  readonly name: string
  readonly tag: string | null
}

/**
 * The topic of a mistake. The kind of exercise decides the ones that are about words (an article or a gender, a match of
 * words, a dictation); every other exercise is about the grammar point it names itself, else the one of its lesson, else
 * the lesson's own written point, and a mistake with none of them still has a place: the group with no topic.
 */
function placeOf(row: MistakeRow, context: TopicContext): Placed {
  if (formKindOf(row.id) !== null) return { key: 'forms', section: 'grammar', name: context.names.forms, tag: null }
  if (row.exercise.activity === 'sentences') return { key: 'sentences', section: 'grammar', name: context.names.sentences, tag: null }
  switch (row.exercise.type) {
    case 'gender':
      return { key: 'articles', section: 'words', name: context.names.articles, tag: null }
    case 'match':
      return { key: 'meaning', section: 'words', name: context.names.meaning, tag: null }
    case 'dictation':
      return { key: 'spelling', section: 'words', name: context.names.spelling, tag: null }
    default:
      break
  }
  const lesson = context.lessons.get(row.lessonId)
  const tag = row.exercise.grammarTag ?? lesson?.grammarTag ?? null
  if (tag !== null) return { key: `g:${tag}`, section: 'grammar', name: context.spine.get(tag) ?? lesson?.grammar ?? tag, tag }
  if (lesson !== undefined && lesson.grammar !== '') return { key: `t:${lesson.grammar}`, section: 'grammar', name: lesson.grammar, tag: null }
  return { key: 'other', section: 'grammar', name: context.names.other, tag: null }
}

/** The lesson that teaches a point: the first one whose own point it is, else the lesson of the topic's first mistake. */
function ruleOf(placed: Placed, rows: readonly MistakeRow[], context: TopicContext): Rule | null {
  if (placed.section !== 'grammar' || placed.key === 'other' || placed.key === 'sentences' || placed.key === 'forms') return null
  if (placed.tag !== null) {
    for (const facts of context.lessons.values()) if (facts.grammarTag === placed.tag) return facts.rule
  }
  const first = rows[0]
  return first === undefined ? null : (context.lessons.get(first.lessonId)?.rule ?? null)
}

const byLatest = (a: MistakeRow, b: MistakeRow): number => (a.at === b.at ? 0 : a.at > b.at ? -1 : 1)

/**
 * The mistakes by topic, in two sections (grammar, words). The topic with the most mistakes comes first, equal counts keep the
 * order of the content; inside a topic the latest mistake comes first and is the one shown under the name.
 */
export function topicsOf(rows: readonly MistakeRow[], context: TopicContext): MistakeSections {
  const order: string[] = []
  const placed = new Map<string, Placed>()
  const members = new Map<string, MistakeRow[]>()
  for (const row of rows) {
    const place = placeOf(row, context)
    if (!placed.has(place.key)) {
      placed.set(place.key, place)
      order.push(place.key)
      members.set(place.key, [])
    }
    members.get(place.key)?.push(row)
  }
  const topics = order.flatMap((key): MistakeTopic[] => {
    const place = placed.get(key)
    const own = [...(members.get(key) ?? [])].sort(byLatest)
    const latest = own[0]
    if (place === undefined || latest === undefined) return []
    return [{ key, section: place.section, name: place.name, rows: own, latest, rule: ruleOf(place, own, context) }]
  })
  const section = (id: TopicSection): readonly MistakeTopic[] => topics.filter((topic) => topic.section === id).sort((a, b) => b.rows.length - a.rows.length)
  return { grammar: section('grammar'), words: section('words') }
}

/** The mistake as it reads under the name of its topic: an article exercise reads as the word with its article (`das Fahrrad`), the others as their right form. */
export function topicLineOf(row: MistakeRow, profile: LanguageProfile): string {
  const { exercise } = row
  if (exercise.type !== 'gender') return row.line
  const article = profile.articleFor(exercise.noun, exercise.answer)
  return article === null ? exercise.noun : article.endsWith("'") ? `${article}${exercise.noun}` : `${article} ${exercise.noun}`
}

const SECONDS_PER_MISTAKE = 25

/** About how long training `count` mistakes takes, in whole minutes, at least one. */
export const estimateMinutes = (count: number): number => Math.max(1, Math.round((count * SECONDS_PER_MISTAKE) / 60))

/** Training mistakes: one free turn per exercise, in the order given (all of them, or one topic's). */
export const mistakeTurns = (rows: readonly MistakeRow[]): readonly Turn[] => rows.map((r): Turn => ({ kind: 'exercise', id: r.id, group: 'free', again: false }))
