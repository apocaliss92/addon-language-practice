/** A tap on the study reminder opens the day's review, once per opening of the app (planning#1504). */
import { createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderState } from '../../test-kit/hooks.js'
import { fire, render } from '../../test-kit/render.js'
import { host } from '../../test-kit/viewer-kit.js'
import { resetWorld } from '../../test-kit/world.js'
import { ReviewLanding } from '../ReviewLanding.js'

const today = vi.hoisted((): { value: unknown; content: string } => ({ value: null, content: 'ready' }))
vi.mock('react', async (original) => (await import('../../test-kit/hooks.js')).reactWithTestHooks(original))
vi.mock('../use-today.js', () => ({ useToday: () => today.value }))
vi.mock('../../practice.js', () => ({ usePractice: () => ({ ready: true, content: today.content }) }))
vi.mock('../../voice.js', () => ({ useVoice: () => ({ settled: true }) }))
vi.mock('../ReviewSession.js', () => ({ ReviewSession: 'ReviewSession' }))

const plan = (total: number, firstDay = false): unknown => ({ plan: { total }, firstDay })
const draw = (): ReturnType<typeof render> => render(createElement(ReviewLanding))
/** Draws again after something outside the screen changed (the host, the course). */
const redraw = (screen: ReturnType<typeof render>): void => {
  renderState.markDirty()
  screen.flush()
}
const OPENINGS: readonly Readonly<Record<string, string>>[] = [{}, { section: 'history' }, { target: 'day:2026-12-21' }]

describe('the landing of a study reminder', () => {
  beforeEach(() => {
    resetWorld()
    today.value = plan(4)
    today.content = 'ready'
  })

  it('opens the review over the app when it was opened with the target', () => {
    host.launch = { target: 'review:today' }
    const screen = draw()
    redraw(screen)
    expect(screen.ofType('ReviewSession')).toHaveLength(1)
    expect(screen.ofType('ReviewSession')[0]?.props['today']).toBe(today.value)
  })

  it('draws nothing when the app was opened plainly, or with a target of another app', () => {
    for (const launch of OPENINGS) {
      host.launch = launch
      const screen = draw()
      redraw(screen)
      expect(screen.nodes()).toEqual([])
    }
  })

  it('is applied once per opening: leaving the review does not bring it back, a new opening does', () => {
    host.launch = { target: 'review:today' }
    const screen = draw()
    redraw(screen)
    fire(screen.ofType('ReviewSession')[0] ?? screen.get('missing'), 'onExit')
    redraw(screen)
    expect(screen.nodes()).toEqual([])
    // The same opening drawn again (the plan moved): still closed.
    today.value = plan(3)
    redraw(screen)
    expect(screen.nodes()).toEqual([])
    // The host hands a new object at every opening, equal params included.
    host.launch = { target: 'review:today' }
    redraw(screen)
    expect(screen.ofType('ReviewSession')).toHaveLength(1)
  })

  it('waits for the course, and opens nothing when there is nothing to review', () => {
    host.launch = { target: 'review:today' }
    today.value = null
    const screen = draw()
    redraw(screen)
    expect(screen.nodes()).toEqual([])
    today.value = plan(2)
    redraw(screen)
    expect(screen.ofType('ReviewSession')).toHaveLength(1)

    for (const nothing of [plan(0), plan(5, true)]) {
      host.launch = { target: 'review:today' }
      today.value = nothing
      const empty = draw()
      redraw(empty)
      expect(empty.nodes()).toEqual([])
      // It was used up: words that become due later do not open a review nobody asked for.
      today.value = plan(4)
      redraw(empty)
      expect(empty.nodes()).toEqual([])
    }
  })

  it('does not read a course still loading as nothing to review', () => {
    host.launch = { target: 'review:today' }
    today.content = 'loading'
    today.value = plan(0)
    const screen = draw()
    redraw(screen)
    expect(screen.nodes()).toEqual([])
    today.content = 'ready'
    today.value = plan(4)
    redraw(screen)
    expect(screen.ofType('ReviewSession')).toHaveLength(1)
  })

  it('keeps the review open while its own plan runs out', () => {
    host.launch = { target: 'review:today' }
    const screen = draw()
    redraw(screen)
    today.value = plan(0)
    redraw(screen)
    expect(screen.ofType('ReviewSession')).toHaveLength(1)
  })
})
