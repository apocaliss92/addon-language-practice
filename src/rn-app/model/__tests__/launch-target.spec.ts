import { describe, expect, it } from 'vitest'
import { buildApp } from '../../../app-source.js'
import { REMINDER_TARGET } from '../../../hub/reminders.js'
import { landingOf } from '../launch-target.js'

describe('landingOf', () => {
  it('reads the target a study reminder opens, of a kind the app declares', () => {
    expect(landingOf(REMINDER_TARGET)).toBe('review')
    expect(buildApp('1')[0]?.acceptsTargets).toContain(REMINDER_TARGET.split(':')[0])
  })

  it('is nothing for no target, another kind, or a value it does not know', () => {
    expect(landingOf(undefined)).toBeNull()
    expect(landingOf('')).toBeNull()
    expect(landingOf('day:2026-12-21')).toBeNull()
    expect(landingOf('review:tomorrow')).toBeNull()
    expect(landingOf('review')).toBeNull()
  })
})
