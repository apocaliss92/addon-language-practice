import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const source = (name: string): string => readFileSync(new URL(`../../player/${name}`, import.meta.url), 'utf8')

/** The screens are not rendered in a spec; what they must call is pinned here, and what they call is specified in the model. */
describe('how the player is wired to the model', () => {
  const player = source('ExercisePlayer.tsx')
  const stage = source('ExerciseStage.tsx')

  it('opens the lesson through openLesson, so hidden exercises are dropped and a held skip is stored on mount', () => {
    expect(player).toContain('openLesson(')
    expect(player).toMatch(/useEffect\(\(\) => \{\s*try \{\s*store\(opened\.step\)/)
  })

  it('stores through storeStep, a failed save never trapping the learner', () => {
    expect(player).toContain('storeStep(step,')
    expect(player).toContain('advanceStep(step,')
  })

  it('stores an answer when it is checked, and Continue goes through the once guard', () => {
    expect(stage).toMatch(/onStore\(step\)/)
    expect(stage).toContain('once((step: Step) => latest.current(step))')
    expect(stage).toContain('onPress={() => advance(checked.step)}')
    expect(stage).not.toContain('onPress={() => onAdvance(')
  })

  it('a resumed lesson is given its stored record, not only a list of ids', () => {
    expect(player).toContain('record')
    expect(source('ExercisePlayer.tsx')).not.toContain('doneIds')
  })

  it('writes a gender and the lines to remember through the shared labels', () => {
    expect(stage).toContain('t(`gender.${gender}`)')
    expect(source('LessonResult.tsx')).toContain('reviewLine(exercise, genderLabel)')
  })
})
