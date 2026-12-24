import { describe, expect, it } from 'vitest'
import { finishLesson } from '../../../shared/__tests__/fixtures.js'
import { emptyProgress } from '../../../shared/progress.js'
import { courseLevel } from '../../../shared/sentences/__tests__/course.js'
import { translatorFor } from '../../i18n/index.js'
import { levelAfterProgress } from '../level-flow.js'
import { continueTarget, levelPercent, unitRows } from '../path.js'

const NOW = new Date('2026-12-24T08:00:00.000Z')
const VOICE = { speak: true, recognise: true }
const SILENT = { speak: false, recognise: false }
const b1 = courseLevel('b1')
const listed = b1.units.map((u) => ({ id: u.id, exercises: u.lessons.reduce((sum, l) => sum + l.exercises.length, 0) }))
const after = (units: number) => b1.units.slice(0, units).flatMap((u) => u.lessons).reduce((p, l) => finishLesson(p, l.id, 0.9, NOW, 'Europe/Rome'), emptyProgress('it-de', NOW))

describe('German B1, all fifteen units', () => {
  it.each([['with a voice', VOICE], ['without one', SILENT]])('is at 100%% with nothing left to do once every lesson is done, on a phone %s', (_, caps) => {
    expect(b1.units).toHaveLength(15)
    expect(levelPercent(b1, listed, after(15), caps)).toBe(100)
    expect(continueTarget(unitRows(b1, [], after(15), caps))).toBeNull()
  })

  it('goes on at the first new unit, under 100%, for who had finished the ten units published before', () => {
    const p = after(10)
    expect(levelPercent(b1, listed, p, VOICE)).toBeLessThan(70)
    expect(continueTarget(unitRows(b1, [], p, VOICE))?.unit.unit.id).toBe('was-ist-geschehen')
  })

  it('keeps the learner at B1 when it is done, since no level follows it yet', () => {
    expect(levelAfterProgress(after(15), [b1], 'B1', VOICE)).toBe('B1')
  })

  it('says the level is finished, no longer "published so far"', () => {
    expect(translatorFor('it')('path.levelDone', { level: 'B1' })).toBe('Hai finito tutte le unità di B1.')
    expect(translatorFor('en')('path.levelDone', { level: 'B1' })).toBe('You have finished every unit of B1.')
  })
})
