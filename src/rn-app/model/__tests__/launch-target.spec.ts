import { describe, expect, it } from 'vitest'
import { buildApp } from '../../../app-source.js'
import { REVIEW_TODAY_TARGET, reviewTargetOf } from '../../../shared/landing.js'
import { landingOf } from '../launch-target.js'

describe('landingOf', () => {
  it('reads the target a study reminder opens, of a kind the app declares', () => {
    expect(landingOf(reviewTargetOf('it-de'))).toEqual({ kind: 'review', pair: 'it-de' })
    // One sent before it carried the pair.
    expect(landingOf(REVIEW_TODAY_TARGET)).toEqual({ kind: 'review', pair: null })
    expect(buildApp('1')[0]?.acceptsTargets).toContain(reviewTargetOf('it-de').split(':')[0])
  })

  it('is nothing for no target, another kind, or a value it does not know', () => {
    expect(landingOf(undefined)).toBeNull()
    expect(landingOf('')).toBeNull()
    expect(landingOf('day:2026-12-21')).toBeNull()
    expect(landingOf('review:tomorrow')).toBeNull()
    expect(landingOf('review')).toBeNull()
    expect(landingOf('review:today@')).toBeNull()
    expect(landingOf('review:today@xx-yy')).toBeNull()
  })
})
