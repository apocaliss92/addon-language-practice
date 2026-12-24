import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LevelSourceSchema, PlacementTestSchema, UnitFileSchema, type Exercise, type Level, type LevelContent, type PlacementTest } from '../../shared/content-schema.js'
import { finishLesson } from '../../shared/__tests__/fixtures.js'
import { setLevel } from '../../shared/progress.js'
import { LearnSection } from '../LearnSection.js'
import type { UnitGap } from '../model/path.js'
import { fire, fireAction, render, type Screen } from '../test-kit/render.js'
import { NOW, resetWorld, world } from '../test-kit/world.js'

const read = (path: string): unknown => JSON.parse(readFileSync(new URL(`../../../content/${path}`, import.meta.url), 'utf8'))
/** A level with its first unit only: enough for a path, and quick to read. */
function levelOf(pair: 'it-de' | 'en-it', level: string): LevelContent {
  const index = LevelSourceSchema.parse(read(`${pair}/${level}/index.json`))
  const [from, to] = pair === 'it-de' ? (['it', 'de'] as const) : (['en', 'it'] as const)
  return { id: `${pair}-${level}`, from, to, level: index.level, title: index.title, version: index.version, units: index.units.slice(0, 1).map((u) => UnitFileSchema.parse(read(`${pair}/${level}/${u.id}.json`))) }
}
const GERMAN = ['a1', 'a2', 'b1'].map((level) => levelOf('it-de', level))
const ITALIAN = ['a1', 'a2'].map((level) => levelOf('en-it', level))
const testOf = (pair: string): PlacementTest => PlacementTestSchema.parse(read(`${pair}/placement.json`))

let modules: readonly LevelContent[] = GERMAN
let gapsByLevel: Record<string, readonly UnitGap[]> = {}
let catalog: unknown = null

vi.mock('react', async (original) => (await import('../test-kit/hooks.js')).reactWithTestHooks(original))
vi.mock('../practice.js', async () => {
  const kit = await import('../test-kit/world.js')
  return { usePractice: () => ({ ...(kit.practiceOfWorld() as object), ready: true, content: 'ready', modules, needsUpdate: false, syncPending: false, saveFailed: false, missingUnits: [], gapsByLevel, catalog, downloads: null, unitRefs: [], unreadableLevels: [], keepUnitOf: () => undefined, loadPlacement: async () => testOf(kit.world.pair) }) }
})
vi.mock('../voice.js', () => ({ useVoice: () => ({ settled: true, caps: { speak: true, recognise: true } }) }))
vi.mock('../voice/ListenButton.js', () => ({ ListenButton: 'ListenButton', ListenLine: ({ children }: { readonly children: unknown }) => children }))
vi.mock('../player/SpeakBody.js', () => ({ SpeakBody: 'SpeakBody' }))
vi.mock('../player/ListenBody.js', () => ({ ListenBody: 'ListenBody' }))
vi.mock('../review/use-grammar-spine.js', () => ({ useGrammarLabels: () => new Map() }))

async function begin(): Promise<Screen> {
  const screen = render(createElement(LearnSection, {}))
  fire(screen.get('placement'), 'onPress')
  await screen.settle()
  return screen
}

function answer(screen: Screen, exercise: Exercise, right: boolean): void {
  if (exercise.type === 'choice') {
    const option = exercise.options[right ? exercise.answer : (exercise.answer + 1) % exercise.options.length]
    fire(screen.ofType('OptionRow').find((row) => row.props['label'] === option)!, 'onPress')
  } else if (exercise.type === 'fill' || exercise.type === 'translate') {
    fire(screen.ofType('TextInput')[0]!, 'onChangeText', right ? exercise.answers[0] : 'xyz')
  } else throw new Error(`a placement question of type ${exercise.type}`)
  screen.flush()
  fire(screen.get('check'), 'onPress')
  screen.flush()
}

/** Takes the test, right or wrong level by level; gives the progress line drawn at every question asked. */
function take(screen: Screen, right: Partial<Record<Level, boolean>>): readonly string[] {
  const lines: string[] = []
  for (const { level, exercise } of testOf(world.pair).items) {
    if (screen.find('check') === null) break
    lines.push(`${level} ${/\d+ (?:di|of) \d+/.exec(screen.text())?.[0] ?? ''}`)
    answer(screen, exercise, right[level] ?? false)
  }
  return lines
}

const count = (level: string, total: number): string[] => Array.from({ length: total }, (_, i) => `${level} ${i + 1} di ${total}`)

describe('the placement test', () => {
  beforeEach(() => {
    resetWorld()
    modules = GERMAN
    gapsByLevel = {}
    catalog = null
  })

  it('nothing right in A1: eight questions, then the learner starts at A1', async () => {
    const screen = await begin()
    expect(take(screen, {})).toEqual(count('A1', 8))
    expect(screen.text()).toContain('Parti da A1')
    expect(world.progress.level).toBe('A1')
  })

  it('A1 passed, A2 not: sixteen questions, counted level by level, then A2', async () => {
    const screen = await begin()
    expect(take(screen, { A1: true })).toEqual([...count('A1', 8), ...count('A2', 8)])
    expect(world.progress.level).toBe('A2')
  })

  it('both passed: sixteen questions, none of B1, then B1', async () => {
    const screen = await begin()
    expect(take(screen, { A1: true, A2: true })).toEqual([...count('A1', 8), ...count('A2', 8)])
    expect(screen.text()).toContain('Parti da B1')
    expect(world.progress.level).toBe('B1')
  })

  it('names the level the questions are of', async () => {
    const screen = await begin()
    expect(screen.text()).toContain('Test di livello · A1')
    take(screen, {})
    fireAction(screen.ofType('EmptyState')[0]!)
    screen.flush()
    expect(screen.find('placement')).not.toBeNull()
  })

  it('left half way it stores nothing, keeps the level stored before, and starts over', async () => {
    world.progress = setLevel(world.progress, 'B1', NOW)
    const before = world.progress
    const screen = await begin()
    for (const { exercise } of testOf('it-de').items.slice(0, 10)) answer(screen, exercise, true)
    expect(screen.text()).toContain('3 di 8')
    fire(screen.ofType('ScreenToolbar')[0]!, 'onBack')
    screen.flush()
    expect(world.progress).toBe(before)
    fire(screen.get('placement'), 'onPress')
    await screen.settle()
    expect(screen.text()).toContain('Test di livello · A1')
    expect(screen.text()).toContain('1 di 8')
  })

  it('from English to Italian, with two levels, asks the four questions of A1 only', async () => {
    resetWorld('en-it')
    modules = ITALIAN
    const screen = await begin()
    expect(take(screen, { A1: true })).toEqual(count('A1', 4))
    expect(world.progress.level).toBe('A2')
  })
})

describe('the line of a level with nothing left to do', () => {
  const b1 = GERMAN[2]!
  const DONE = 'Hai finito tutte le unità di B1.'
  const MISSING = "Hai finito le unità di B1 che sono qui. Alcune non si sono caricate: serve l'hub."

  beforeEach(() => {
    resetWorld()
    modules = GERMAN
    gapsByLevel = {}
    catalog = null
    world.progress = b1.units.flatMap((u) => u.lessons).reduce((p, l) => finishLesson(p, l.id, 0.9, NOW, 'Europe/Rome'), setLevel(world.progress, 'B1', NOW))
  })

  it('says the level is finished when every unit is here', () => {
    expect(render(createElement(LearnSection, {})).text()).toContain(DONE)
  })

  it('says some units are missing when one was not loaded', () => {
    gapsByLevel = { [b1.id]: [{ id: 'auf-jobsuche', title: 'Cercare lavoro', position: 1, reason: 'unreachable' }] }
    const text = render(createElement(LearnSection, {})).text()
    expect(text).toContain(MISSING)
    expect(text).not.toContain(DONE)
  })

  it('says it too when the hub lists a unit this phone has not read yet', () => {
    catalog = { levels: [{ pair: 'it-de', level: 'B1', units: [b1.units[0]!.id, 'auf-jobsuche'].map((id) => ({ id, exercises: 66, lessons: 5 })) }] }
    const text = render(createElement(LearnSection, {})).text()
    expect(text).toContain(MISSING)
    expect(text).not.toContain(DONE)
  })
})
