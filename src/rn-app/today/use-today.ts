import { splitPair } from '../../shared/content/common.js'
import { planCards } from '../model/dictionary/word-cards.js'
import { useMemo } from 'react'
import type { ActivityId, Level } from '../../shared/content-schema.js'
import { currentStreak, type Progress } from '../../shared/progress.js'
import { cardIndex, type CardView } from '../model/level-flow.js'
import { effectiveLength, type EffectiveLength } from '../model/today/length.js'
import { activitiesOf, usableActivities } from '../model/today/activities.js'
import { buildPlan, type Plan } from '../model/today/plan.js'
import { formPool, formsReady, grammarLessons } from '../model/practice/form-pool.js'
import { metOnly, sentencePool } from '../model/practice/sentence-pool.js'
import { poolOf, type PoolExercise } from '../model/today/pool.js'
import { groupStats, daySummary, type DaySummary, type GroupStats } from '../model/today/stats.js'
import { weekOf, type WeekCell } from '../model/today/week.js'
import { continueTarget, unitRows, type ContinueTarget } from '../model/path.js'
import { usePractice } from '../practice.js'
import { capabilitiesOf, type VoiceStatus } from '../model/voice/status.js'
import { useVoice } from '../voice.js'
import { useDay } from './use-day.js'
import { usePhoneState, type PhoneState } from './use-phone-state.js'

export interface TodayData {
  readonly progress: Progress
  readonly pair: string
  readonly day: string
  readonly zone: string
  readonly plan: Plan
  readonly stats: readonly GroupStats[]
  readonly summary: DaySummary
  readonly length: EffectiveLength
  readonly phone: PhoneState
  readonly pool: readonly PoolExercise[]
  /** What free training may ask: the pool, and the forms of the words met, which the daily review never asks. */
  readonly training: readonly PoolExercise[]
  /** The activities that are on AND can run here. */
  readonly activities: readonly ActivityId[]
  readonly cards: ReadonlyMap<string, CardView>
  readonly streak: number
  readonly week: readonly WeekCell[]
  /** The lesson to go on with, in the learner's level. */
  readonly lesson: ContinueTarget | null
  /** Nothing has been learned yet: no lesson answered and no card. */
  readonly firstDay: boolean
  /** What the phone's voice and ears can do; not-known until the phone has answered. */
  readonly voice: VoiceStatus
}

/** The data of the daily review for the active pair, or null while there is no progress or no pair. */
export function useToday(): TodayData | null {
  const { modules, pair, progress, gapsByLevel } = usePractice()
  const phone = usePhoneState(pair)
  const { status: voice } = useVoice()
  const now = new Date()
  const { day, zone } = useDay()
  const mine = useMemo(() => (pair === null ? [] : modules.filter((m) => `${m.from}-${m.to}` === pair)), [modules, pair])
  const lessonPool = useMemo(() => (pair === null ? [] : poolOf(modules, pair)), [modules, pair])
  const sentences = useMemo(() => sentencePool(mine), [mine])
  const forms = useMemo(() => formPool(mine), [mine])
  const grammar = useMemo(() => grammarLessons(mine), [mine])
  const lessonCards = useMemo(() => cardIndex(mine), [mine])
  const kept = progress?.words
  const learned = pair === null ? null : (splitPair(pair)?.to ?? null)
  const wordLevel: Level = progress?.level ?? mine[0]?.level ?? 'A1'
  // The dictionary words in review have cards of their own, built from what the progress keeps: no module holds them.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cards = useMemo(() => planCards(lessonCards, progress, learned, wordLevel), [lessonCards, kept, learned, wordLevel])
  if (progress === null || pair === null) return null

  const pool = [...lessonPool, ...metOnly(sentences, progress)]
  const training = [...pool, ...formsReady(metOnly(forms, progress), grammar, progress)]
  const activities = usableActivities(progress.activities, voice).filter((id) => activitiesOf(pair).includes(id))
  const length = effectiveLength(progress.reviewMinutes, phone.length, day)
  const plan = buildPlan({ progress, pool, cardIds: new Set(cards.keys()), day, zone, minutes: length.minutes, activities })
  const level: Level | null = progress.level ?? mine[0]?.level ?? null
  const module = mine.find((m) => m.level === level)
  const lesson = module === undefined ? null : continueTarget(unitRows(module, gapsByLevel[module.id] ?? [], progress, capabilitiesOf(voice)))
  const firstDay = Object.keys(progress.completed).length === 0 && Object.keys(progress.cards).length === 0
  return {
    progress,
    pair,
    day,
    zone,
    plan,
    stats: groupStats(plan, progress, day),
    summary: daySummary(plan, progress, day),
    length,
    phone,
    pool,
    training,
    activities,
    cards,
    streak: currentStreak(progress, now, zone),
    week: weekOf(progress, day),
    lesson,
    firstDay,
    voice,
  }
}
