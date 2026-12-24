import { createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LevelContent } from '../../shared/content-schema.js'
import { sampleLevel, sampleUnit } from '../../shared/content/__tests__/sample.js'
import { lessonScoreOf, markExercise, type LessonOutcome } from '../../shared/progress.js'
import { fire, render, type Screen } from '../test-kit/render.js'
import { NOW, resetWorld, world } from '../test-kit/world.js'
import { LearnSection } from '../LearnSection.js'
import { ExercisePlayer } from '../player/ExercisePlayer.js'

const unit = sampleUnit()
const lesson = unit.lessons[0]!
const ids = lesson.exercises.map((e) => e.id)
const { units: _units, ...level } = sampleLevel()
const module: LevelContent = { ...level, id: 'it-de-a1', from: 'it', to: 'de', units: [unit] }

vi.mock('react', async (original) => (await import('../test-kit/hooks.js')).reactWithTestHooks(original))
vi.mock('../practice.js', async () => {
  const { practiceOfWorld } = await import('../test-kit/world.js')
  return { usePractice: () => ({ ...(practiceOfWorld() as object), ready: true, content: 'ready', modules: [module], needsUpdate: false, syncPending: false, saveFailed: false, missingUnits: [], gapsByLevel: {}, downloads: null, unitRefs: [], unreadableLevels: [], keepUnitOf: () => undefined }) }
})
vi.mock('../voice.js', () => ({ useVoice: () => ({ settled: true, caps: { speak: true, recognise: true } }) }))
vi.mock('../voice/ListenButton.js', () => ({ ListenButton: 'ListenButton', ListenLine: ({ children }: { readonly children: unknown }) => children }))
vi.mock('../player/SpeakBody.js', () => ({ SpeakBody: 'SpeakBody' }))
vi.mock('../player/ListenBody.js', () => ({ ListenBody: 'ListenBody' }))
vi.mock('../review/use-grammar-spine.js', () => ({ useGrammarLabels: () => new Map() }))

/** The learner answered the first `count` exercises of the lesson, as `outcome`. */
function answer(count: number, outcome: LessonOutcome = 'right'): void {
  for (const id of ids.slice(0, count)) world.progress = markExercise(world.progress, lesson.id, id, outcome, NOW, 'Europe/Rome', ids)
}

const press = (screen: Screen, id: string): void => {
  fire(screen.get(id), 'onPress')
  screen.flush()
}

function openLesson(): Screen {
  const screen = render(createElement(LearnSection, {}))
  press(screen, `unit-${unit.id}`)
  press(screen, `lesson-${lesson.id}`)
  if (screen.find('intro-start') !== null) press(screen, 'intro-start')
  return screen
}

const scoreNow = (): number | null => lessonScoreOf(world.progress, lesson.id, ids)

describe('"Next" in a lesson already done', () => {
  beforeEach(() => {
    resetWorld()
  })

  it('is not there in a lesson never finished, new or half-way', () => {
    expect(openLesson().find('pass-next')).toBeNull()
    answer(3)
    expect(openLesson().find('pass-next')).toBeNull()
  })

  it('goes through the whole lesson with nothing stored: no mistake, no card, no skip, the best result kept', () => {
    answer(ids.length)
    const before = world.progress
    const screen = openLesson()
    for (const _ of ids) press(screen, 'pass-next')
    expect(screen.find('result-done')).not.toBeNull()
    expect(world.progress.mistakes).toEqual(before.mistakes)
    expect(world.progress.cards).toEqual(before.cards)
    expect(world.progress.days).toEqual(before.days)
    expect(world.progress.completed[lesson.id]?.outcomes).toEqual({})
    expect(scoreNow()).toBe(1)
  })

  it('ends on a page with no zeros and no 0%, that names the best result as such', () => {
    answer(ids.length)
    const screen = openLesson()
    for (const _ of ids) press(screen, 'pass-next')
    expect(screen.text()).toContain('Lezione riguardata')
    expect(screen.text()).toContain('Il tuo risultato migliore: 100%')
    expect(screen.text()).not.toContain('risposte giuste')
    expect(screen.text()).not.toMatch(/\b0%/)
  })

  it('is there on a resumed run of a lesson finished once, and goes when the answer is checked', () => {
    answer(ids.length)
    const first = openLesson()
    fire(first.ofType('OptionRow')[0]!, 'onPress')
    first.flush()
    press(first, 'check')
    expect(first.find('pass-next')).toBeNull()
    first.unmount()
    expect(Object.keys(world.progress.completed[lesson.id]?.outcomes ?? {})).toHaveLength(1)
    expect(openLesson().find('pass-next')).not.toBeNull()
  })

  it('is never there in a placement, even if asked for', () => {
    const player = (silent: boolean): Screen => render(createElement(ExercisePlayer, { title: 'Test', exercises: lesson.exercises, language: 'de', caps: { speak: true, recognise: true }, onFinish: () => undefined, onExit: () => undefined, passable: true, silent }))
    expect(player(true).find('pass-next')).toBeNull()
    expect(player(false).find('pass-next')).not.toBeNull()
  })

  it('goes back to what was just passed over, never past an answer', () => {
    answer(ids.length)
    const screen = openLesson()
    expect(screen.find('pass-back')).toBeNull()
    press(screen, 'pass-next')
    expect(screen.text()).toContain(`2 di ${ids.length}`)
    press(screen, 'pass-back')
    expect(screen.text()).toContain(`1 di ${ids.length}`)
    expect(screen.find('pass-back')).toBeNull()
  })

  it('a wrong answer among exercises passed over does not lower the best, and the lesson opens from its start next time', () => {
    answer(ids.length)
    const screen = openLesson()
    fire(screen.ofType('OptionRow')[1]!, 'onPress')
    screen.flush()
    press(screen, 'check')
    press(screen, 'continue')
    while (screen.find('result-done') === null) press(screen, 'pass-next')
    expect(screen.text()).toContain(`${ids.length - 1} esercizi senza risposta`)
    expect(screen.text()).toContain('Il tuo risultato migliore: 100%')
    press(screen, 'result-done')
    expect(scoreNow()).toBe(1)
    expect(world.progress.completed[lesson.id]).toMatchObject({ finished: true, outcomes: {} })
    screen.unmount()
    expect(openLesson().text()).toContain(`1 di ${ids.length}`)
  })
})
