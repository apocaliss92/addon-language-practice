import { createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LessonItem, LevelContent } from '../../shared/content-schema.js'
import { addWords, setLevel } from '../../shared/progress.js'
import { recogniseCard } from '../../shared/id-maps.js'
import { levelWith, says } from '../../shared/sentences/__tests__/course.js'
import { formPool } from '../model/practice/form-pool.js'
import { startSession } from '../model/session.js'
import { ExerciseStage } from '../player/ExerciseStage.js'
import { render, type Screen } from '../test-kit/render.js'
import { NOW, practiceOfWorld, resetWorld, world } from '../test-kit/world.js'
import { useToday, type TodayData } from '../today/use-today.js'
import { VoiceProvider } from '../voice.js'

const course = vi.hoisted(() => ({ modules: [] as unknown[] }))

vi.mock('react', async (original) => (await import('../test-kit/hooks.js')).reactWithTestHooks(original))
vi.mock('../practice.js', () => ({ usePractice: () => ({ ...Object(practiceOfWorld()), modules: course.modules, gapsByLevel: {} }) }))

const KATZE: LessonItem = { id: 'katze', kind: 'word', pos: 'noun', term: 'Katze', gender: 'feminine', plural: 'Katzen', meaning: 'gatto', level: 'A1', examples: [says('Die Katze schläft.')] }
const GUT: LessonItem = { id: 'gut', kind: 'word', pos: 'adjective', term: 'gut', comparative: 'besser', superlative: 'am besten', meaning: 'buono', level: 'A1', examples: [says('Das ist gut.')] }
const modules: readonly LevelContent[] = [levelWith([KATZE, GUT])]

async function ask(id: string): Promise<Screen> {
  const exercise = formPool(modules).find((p) => p.exercise.id === id)?.exercise
  if (exercise === undefined) throw new Error(`no ${id}`)
  const stage = createElement(ExerciseStage, { exercise, session: startSession([exercise], [], 1), language: 'de', seed: 's', silent: false, saving: null, onStore: () => undefined, onAdvance: () => undefined, onSettle: () => undefined, onSkip: () => undefined })
  const screen = render(createElement(VoiceProvider, { tag: 'de-DE', children: stage }))
  await screen.settle()
  return screen
}

describe('a form on the screen', () => {
  beforeEach(() => {
    resetWorld()
    course.modules = [...modules]
  })

  it('shows the noun of a plural in the box of its gender, and the gap after the article of the plural', async () => {
    const screen = await ask('form-katze-plural')
    expect(screen.find('gender-box')).not.toBeNull()
    expect(screen.text()).toContain('die Katze')
    expect(screen.text().split(' | ')).toContain('die ___')
    expect(screen.text()).toContain('Scrivi la forma giusta')
  })

  it('shows no box for the form of another word', async () => {
    const screen = await ask('form-gut-comparative')
    expect(screen.find('gender-box')).toBeNull()
    expect(screen.text()).toContain('gut, ___')
  })
})

describe('where forms are asked', () => {
  it('in free training, never in the daily review', async () => {
    resetWorld()
    course.modules = [...modules]
    world.progress = setLevel(addWords(world.progress, [{ id: recogniseCard('katze') }], NOW), 'B1', NOW)
    const seen: (TodayData | null)[] = []
    const Probe = (): null => {
      seen.push(useToday())
      return null
    }
    const screen = render(createElement(VoiceProvider, { tag: 'de-DE', children: createElement(Probe) }))
    await screen.settle()
    const today = seen.at(-1)
    expect(today?.training.map((p) => p.exercise.id)).toEqual(['form-katze-plural'])
    expect(today?.pool).toEqual([])
    screen.unmount()
  })
})
