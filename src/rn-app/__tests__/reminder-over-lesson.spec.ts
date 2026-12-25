/**
 * A tap on a reminder about another pair, with a lesson or a placement test open below: the review is of the pair asked,
 * and what was open is found as it was, on its own pair (planning#1504). The provider, the sections and the review are the real ones.
 */
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LevelSourceSchema, PlacementTestSchema, UnitFileSchema, type Catalog, type CatalogLevel, type Exercise, type LevelIndex, type PlacementTest, type UnitFile } from '../../shared/content-schema.js'
import { recogniseCard } from '../../shared/id-maps.js'
import { keysOf } from '../../shared/layout.js'
import { addWords, emptyProgress, type Progress } from '../../shared/progress.js'
import { ackOf, applyOps, type ProgressOp } from '../../shared/progress-ops.js'
import { finishLesson } from '../../shared/__tests__/fixtures.js'
import { LearnSection } from '../LearnSection.js'
import { PracticeProvider, usePractice, type Practice } from '../practice.js'
import { renderState } from '../test-kit/hooks.js'
import { fire, render, type HostNode, type Screen } from '../test-kit/render.js'
import { host, resetHost } from '../test-kit/viewer-kit.js'
import { OPEN_LIMIT_MS, ReviewLanding } from '../today/ReviewLanding.js'
import { CourseVoice } from '../voice.js'

const hub = vi.hoisted((): { api: unknown } => ({ api: null }))
vi.mock('react', async (original) => (await import('../test-kit/hooks.js')).reactWithTestHooks(original))
vi.mock('../api.js', async (original) => ({ ...(await original<object>()), useLanguageApi: () => hub.api }))
vi.mock('../use-file-store.js', () => ({ useFileStore: () => null }))
vi.mock('../review/use-grammar-spine.js', () => ({ useGrammarLabels: () => new Map() }))

type PairName = 'it-de' | 'en-it'
const read = (path: string): unknown => JSON.parse(readFileSync(new URL(`../../../content/${path}`, import.meta.url), 'utf8'))
interface Course { readonly entry: CatalogLevel; readonly index: LevelIndex; readonly unit: UnitFile; readonly placement: PlacementTest }

/** One level with its first unit: enough for a path. */
function courseOf(pair: PairName, level: 'a1' | 'a2', digit: string): Course {
  const [from, to] = pair === 'it-de' ? (['it', 'de'] as const) : (['en', 'it'] as const)
  const { units, ...source } = LevelSourceSchema.parse(read(`${pair}/${level}/index.json`))
  const first = units[0]
  if (first === undefined) throw new Error(`${pair} has no unit`)
  const unit = UnitFileSchema.parse(read(`${pair}/${level}/${first.id}.json`))
  const lessons = unit.lessons.map((l) => ({ id: l.id, title: l.title, canDo: l.canDo, topic: l.topic, grammar: l.grammar, exercises: l.exercises.length, items: l.items.length }))
  const stamp = { bytes: 1, hash: digit.repeat(16) }
  return {
    entry: { pair, from, to, level: source.level, title: source.title, version: source.version, index: { bytes: 1, hash: `${digit.repeat(15)}0` }, units: [{ id: unit.id, ...stamp, lessons: lessons.length, exercises: 1, items: 1 }], idioms: null },
    index: { ...source, units: [{ id: unit.id, title: first.title, ...stamp, lessons }], idioms: null },
    unit,
    placement: PlacementTestSchema.parse(read(`${pair}/placement.json`)),
  }
}
const COURSES: Readonly<Record<PairName, Course>> = { 'it-de': courseOf('it-de', 'a1', 'a'), 'en-it': courseOf('en-it', 'a1', 'b') }
/** A second level: a placement test asks nothing where there is one level only. */
const GERMAN_A2 = courseOf('it-de', 'a2', 'c')
const isPair = (pair: string): pair is PairName => pair in COURSES
const courseFor = (pair: string, level?: string): Course => {
  if (pair === 'it-de' && level === 'A2') return GERMAN_A2
  if (!isPair(pair)) throw new Error(`no course ${pair}`)
  return COURSES[pair]
}

/** A hub that keeps what it is sent, as the real one does. */
/** `down`: what does not answer. */
interface FakeHub { /** Holds every progress call made while it is set. */ gate: Promise<void> | null; down: 'nothing' | 'progress' | 'all'; readonly held: Map<string, Progress>; readonly sent: { readonly pair: string; readonly op: ProgressOp }[]; readonly chosen: string[] }
const LONG_AGO = new Date(Date.now() - 10 * 86_400_000)
const english = COURSES['en-it'].unit.lessons[0]
const english1 = finishLesson(addWords(emptyProgress('en-it', LONG_AGO), (english?.items ?? []).slice(0, 3).map((item) => ({ id: recogniseCard(item.id) })), LONG_AGO), english?.id ?? '', 1, LONG_AGO, 'UTC')

function startHub(german: Progress = emptyProgress('it-de', LONG_AGO)): FakeHub {
  const fake: FakeHub = { gate: null, down: 'nothing', held: new Map([['it-de', { ...german, rev: 1 }], ['en-it', { ...english1, rev: 1 }]]), sent: [], chosen: [] }
  const progressOf = (pair: string): Progress => fake.held.get(pair) ?? emptyProgress(pair, LONG_AGO)
  const catalog: Catalog = { schemaVersion: 2, generatedAt: '2026-01-01T00:00:00Z', levels: [COURSES['it-de'].entry, GERMAN_A2.entry, COURSES['en-it'].entry], placements: ['it-de', 'en-it'].map((pair) => ({ pair, bytes: 1, hash: '00000000000000cc' })), grammars: [], stories: [] }
  const up = (wanted: 'progress' | 'content'): true => {
    if (fake.down === 'all' || fake.down === wanted) throw new Error('the hub is out of reach')
    return true
  }
  hub.api = {
    catalog: async () => up('content') && catalog,
    files: { index: async (entry: CatalogLevel) => courseFor(entry.pair, entry.level).index, unit: async (entry: CatalogLevel) => courseFor(entry.pair, entry.level).unit, idioms: async () => Promise.reject(new Error('none')) },
    stories: {},
    dictionary: { falseFriends: async () => [] },
    choice: async () => 'it-de',
    chooseOnHub: async (pair: string) => void fake.chosen.push(pair),
    placement: async (pair: string) => courseFor(pair).placement,
    progress: async (pair: string) => {
      up('progress')
      if (fake.gate !== null) await fake.gate
      return { progress: progressOf(pair), notModified: false }
    },
    sendOps: async (pair: string, ops: readonly ProgressOp[]) => {
      up('progress')
      if (fake.gate !== null) await fake.gate
      fake.sent.push(...ops.map((op) => ({ pair, op })))
      const next = { ...applyOps(progressOf(pair), ops, [], new Date()).progress, rev: progressOf(pair).rev + 1 }
      fake.held.set(pair, next)
      return ackOf(next, ops.length, ops)
    },
  }
  return fake
}

const seen: { practice: Practice | null } = { practice: null }
function Probe(): null {
  seen.practice = usePractice()
  return null
}
const app = (): Screen => render(createElement(PracticeProvider, null, createElement(CourseVoice, null, createElement(Probe), createElement(LearnSection), createElement(ReviewLanding))))
const press = async (screen: Screen, testID: string): Promise<void> => {
  fire(screen.get(testID), 'onPress')
  await screen.settle()
}
const tap = async (screen: Screen, target: string): Promise<void> => {
  host.launch = { target }
  renderState.markDirty()
  await screen.settle()
}
const toolbars = (screen: Screen): readonly HostNode[] => screen.ofType('ScreenToolbar')
/** The place in the exercises below: the title and the "n of m" of its toolbar, which is drawn first. */
const placeOf = (screen: Screen): readonly unknown[] => [toolbars(screen)[0]?.props['title'], toolbars(screen)[0]?.props['subtitle']]
const leaveReview = async (screen: Screen): Promise<void> => {
  const bar = toolbars(screen)[1]
  if (bar === undefined) throw new Error('no review is open')
  fire(bar, 'onBack')
  await screen.settle()
}

/** The exercises of the course that are on screen, answered wrong or right as they come: whatever settles is stored. */
const optionsOnScreen = (screen: Screen): readonly HostNode[] => screen.ofType('OptionRow')
async function answerOnScreen(screen: Screen, exercises: readonly Exercise[]): Promise<void> {
  const text = screen.text()
  const exercise = exercises.find((e) => (e.type === 'choice' && optionsOnScreen(screen).some((row) => row.props['label'] === e.options[e.answer]) && text.includes(e.prompt)) || ((e.type === 'fill' || e.type === 'translate') && text.includes(e.prompt)))
  if (exercise?.type === 'choice') fire(optionsOnScreen(screen).find((row) => row.props['label'] === exercise.options[exercise.answer]) ?? screen.get('option'), 'onPress')
  else if (exercise?.type === 'fill' || exercise?.type === 'translate') fire(screen.ofType('TextInput')[0] ?? screen.get('input'), 'onChangeText', exercise.answers[0])
  else throw new Error(`no exercise this spec can answer is on screen: ${text}`)
  await screen.settle()
  await press(screen, 'check')
}

/** The review over the app: one card of the pair asked, rated. */
async function reviewOneCard(screen: Screen): Promise<void> {
  expect(toolbars(screen)).toHaveLength(2)
  await press(screen, 'card-show')
  await press(screen, 'rate-good')
}

/** How many times the cards were reviewed (the phone keeps the times to the minute, so they are not compared). */
const repsOf = (progress: Progress | null | undefined): number => Object.values(progress?.cards ?? {}).reduce((sum, card) => sum + card.reps, 0)
const pairsWritten = (fake: FakeHub, kind: string): readonly string[] => [...new Set(fake.sent.filter(({ op }) => op.op === kind).map(({ pair }) => pair))]
/** From now on a write on the phone lands only once the function returned is called. */
function slowPhone(): () => void {
  let write = (): void => undefined
  const slow = new Promise<void>((resolve) => (write = resolve))
  const setItem = host.storage.setItem
  host.storage.setItem = async (key, value) => {
    await slow
    return setItem(key, value)
  }
  return () => write()
}
const chosenOnPhone = (): string | null => host.storage.items.get('pair') ?? null

describe('a reminder about another pair, tapped over what is open', () => {
  beforeEach(() => {
    resetHost()
    seen.practice = null
  })

  it('a lesson keeps its place, its next answer is of its own pair, and the review wrote only the pair asked', async () => {
    const fake = startHub()
    const screen = app()
    await screen.settle()
    const lesson = COURSES['it-de'].unit.lessons[0]
    if (lesson === undefined) throw new Error('no lesson')
    await press(screen, `unit-${COURSES['it-de'].unit.id}`)
    await press(screen, 'continue-unit')
    if (screen.find('intro-start') !== null) await press(screen, 'intro-start')
    await answerOnScreen(screen, lesson.exercises)
    await press(screen, 'continue')
    const place = placeOf(screen)
    expect(place[0]).toBe(lesson.title)
    const chosenBefore = [chosenOnPhone(), ...fake.chosen]
    const germanBefore = fake.sent.length

    await tap(screen, 'review:today@en-it')
    await reviewOneCard(screen)
    expect(fake.sent.slice(germanBefore).map(({ pair }) => pair)).not.toContain('it-de')
    expect(pairsWritten(fake, 'cards')).toContain('en-it')
    // The app below never left its pair, not even while the review was open.
    expect(seen.practice).toMatchObject({ pair: 'it-de', progress: { pair: 'it-de' } })

    await leaveReview(screen)
    expect(toolbars(screen)).toHaveLength(1)
    expect(placeOf(screen)).toEqual(place)
    const englishAfter = fake.sent.length
    await answerOnScreen(screen, lesson.exercises)
    const after = fake.sent.slice(englishAfter)
    expect(after.some(({ pair, op }) => pair === 'it-de' && op.op === 'lesson')).toBe(true)
    expect(Object.keys(fake.held.get('it-de')?.completed ?? {})).toEqual([lesson.id])
    expect(Object.keys(fake.held.get('en-it')?.completed ?? {})).toEqual([english?.id])
    expect(seen.practice?.pair).toBe('it-de')
    expect([chosenOnPhone(), ...fake.chosen]).toEqual(chosenBefore)
  })

  it('a placement test keeps its place and sets the level of its own pair', async () => {
    const fake = startHub()
    const screen = app()
    await screen.settle()
    const questions = COURSES['it-de'].placement.items.map((item) => item.exercise)
    await press(screen, 'placement')
    await answerOnScreen(screen, questions)
    await answerOnScreen(screen, questions)
    const place = placeOf(screen)

    await tap(screen, 'review:today@en-it')
    await reviewOneCard(screen)
    await leaveReview(screen)
    expect(placeOf(screen)).toEqual(place)

    for (let n = 0; n < questions.length && screen.find('check') !== null; n += 1) await answerOnScreen(screen, questions)
    expect(fake.held.get('it-de')?.level).toBe('A2')
    expect(fake.held.get('en-it')?.level).toBe(english1.level)
    expect(seen.practice?.pair).toBe('it-de')
  })

  it('with a hub that does not take the progress, the answer stays on the phone for the next tap and for the app when that pair is chosen', async () => {
    const fake = startHub()
    const screen = app()
    await screen.settle()
    await tap(screen, 'review:today@en-it')
    expect(toolbars(screen)[1]?.props['subtitle']).toMatch(/^1 (di|of) /)
    fake.down = 'progress'
    await reviewOneCard(screen)
    await leaveReview(screen)
    expect(repsOf(fake.held.get('en-it'))).toBe(0)

    await tap(screen, 'review:today@en-it')
    expect(toolbars(screen)[1]?.props['subtitle']).toMatch(/^2 (di|of) /)
    // Chosen with the review's last writes still on their way to the phone.
    fire(toolbars(screen)[1] ?? screen.get('review'), 'onBack')
    seen.practice?.choosePair('en-it')
    await screen.settle()
    expect(seen.practice).toMatchObject({ pair: 'en-it', progress: { pair: 'en-it' } })
    expect(repsOf(seen.practice?.progress)).toBe(1)
  })

  it('a slow phone: the pair is read only after the last answer of the review is written', async () => {
    const fake = startHub()
    const screen = app()
    await screen.settle()
    await tap(screen, 'review:today@en-it')
    fake.down = 'progress'
    const write = slowPhone()
    await reviewOneCard(screen)
    await leaveReview(screen)
    seen.practice?.choosePair('en-it')
    await screen.settle()
    write()
    await screen.settle()
    expect(repsOf(seen.practice?.progress)).toBe(1)
  })

  it('a slow phone, the review opened twice and then the pair chosen: the first answer is not lost', async () => {
    const fake = startHub()
    const screen = app()
    await screen.settle()
    await tap(screen, 'review:today@en-it')
    fake.down = 'progress'
    const write = slowPhone()
    await reviewOneCard(screen)
    await leaveReview(screen)
    await tap(screen, 'review:today@en-it')
    // The first writes are still under way: nothing is read past them.
    expect(toolbars(screen)).toHaveLength(1)
    seen.practice?.choosePair('en-it')
    await screen.settle()
    write()
    await screen.settle()
    expect(repsOf(seen.practice?.progress)).toBe(1)
  })

  it('the hub not answering while a pair is put away does not hold a review of that pair', async () => {
    const fake = startHub()
    const screen = app()
    await screen.settle()
    fake.gate = new Promise<void>(() => undefined)
    seen.practice?.choosePair('en-it')
    await screen.settle()
    fake.gate = null
    fake.held.set('it-de', { ...addWords(finishLesson(emptyProgress('it-de', LONG_AGO), COURSES['it-de'].unit.lessons[0]?.id ?? '', 1, LONG_AGO, 'UTC'), (COURSES['it-de'].unit.lessons[0]?.items ?? []).map((item) => ({ id: recogniseCard(item.id) })), LONG_AGO), rev: 7 })
    await tap(screen, 'review:today@it-de')
    expect(toolbars(screen)).toHaveLength(2)
  })

  it('a pair chosen again while the hub was taking it stays on the phone', async () => {
    const fake = startHub()
    const screen = app()
    await screen.settle()
    let answer = (): void => undefined
    fake.gate = new Promise<void>((resolve) => (answer = resolve))
    seen.practice?.choosePair('en-it')
    await screen.settle()
    fake.gate = null
    seen.practice?.choosePair('it-de')
    await screen.settle()
    answer()
    await screen.settle()
    expect(seen.practice).toMatchObject({ pair: 'it-de', progress: { pair: 'it-de' } })
    expect(host.storage.items.has(keysOf('it-de').head)).toBe(true)
  })

  it('a review that is not ready in time is given up: the learner is told, and it does not open later', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const fake = startHub()
      const screen = app()
      await screen.settle()
      let answer = (): void => undefined
      fake.gate = new Promise<void>((resolve) => (answer = resolve))
      await tap(screen, 'review:today@en-it')
      vi.advanceTimersByTime(OPEN_LIMIT_MS - 1)
      await screen.settle()
      expect(host.notices).toEqual([])
      vi.advanceTimersByTime(1)
      await screen.settle()
      expect(host.notices).toHaveLength(1)
      answer()
      await screen.settle()
      expect(toolbars(screen)).toHaveLength(1)
      expect(host.notices).toHaveLength(1)
      // Asked again, it opens, and an open review is never given up.
      fake.gate = null
      await tap(screen, 'review:today@en-it')
      vi.advanceTimersByTime(2 * OPEN_LIMIT_MS)
      await screen.settle()
      expect(toolbars(screen)).toHaveLength(2)
      expect(host.notices).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('back online, the answers of the review go to the hub without that pair being opened, and leave the phone', async () => {
    const fake = startHub()
    const screen = app()
    await screen.settle()
    await tap(screen, 'review:today@en-it')
    fake.down = 'progress'
    host.network = { kind: 'offline' }
    await reviewOneCard(screen)
    await leaveReview(screen)
    expect(repsOf(fake.held.get('en-it'))).toBe(0)
    fake.down = 'nothing'
    host.network = { kind: 'wifi' }
    renderState.markDirty()
    await screen.settle()
    expect(repsOf(fake.held.get('en-it'))).toBe(1)
    expect(host.storage.items.has(keysOf('en-it').head)).toBe(false)
    expect(seen.practice?.pair).toBe('it-de')
  })

  it('a review that is open is never put away by the app below', async () => {
    startHub()
    const screen = app()
    await screen.settle()
    await tap(screen, 'review:today@en-it')
    seen.practice?.update((p, now) => addWords(p, [{ id: 'other-word:recognise' }], now))
    await screen.settle()
    expect(host.storage.items.has(keysOf('en-it').head)).toBe(true)
  })

  it('an answer of the hub that comes after the review was left does not write over what the app holds since', async () => {
    const fake = startHub()
    const screen = app()
    await screen.settle()
    await tap(screen, 'review:today@en-it')
    let answer = (): void => undefined
    fake.gate = new Promise<void>((resolve) => (answer = resolve))
    await reviewOneCard(screen)
    await leaveReview(screen)
    fake.gate = null
    seen.practice?.choosePair('en-it')
    await screen.settle()
    fake.down = 'progress'
    seen.practice?.update((p, now) => addWords(p, [{ id: 'later-word:recognise' }], now))
    await screen.settle()
    const queued = (): string => host.storage.items.get(keysOf('en-it').outbox) ?? ''
    expect(queued()).toContain('later-word')
    answer()
    await screen.settle()
    expect(queued()).toContain('later-word')
  })

  it('a course that cannot be read opens nothing, and leaves the app as it is', async () => {
    const fake = startHub()
    const screen = app()
    await screen.settle()
    fake.down = 'all'
    await tap(screen, 'review:today@en-it')
    expect(toolbars(screen)).toHaveLength(1)
    expect(seen.practice?.pair).toBe('it-de')
    // It was used up: the course coming back does not open a review nobody is waiting for.
    fake.down = 'nothing'
    renderState.markDirty()
    await screen.settle()
    expect(toolbars(screen)).toHaveLength(1)
  })
})
