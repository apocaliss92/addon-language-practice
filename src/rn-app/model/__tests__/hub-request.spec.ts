import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HUB_LIMIT_MS, HubTimeout, withLimit } from '../hub-request.js'
import { render } from '../../test-kit/render.js'
import { createElement } from 'react'
import { useLanguageApi, type LanguageApi } from '../../api.js'

vi.mock('react', async (original) => (await import('../../test-kit/hooks.js')).reactWithTestHooks(original))

describe('a request to the hub', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }))
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('ends after the limit, aborted, even when the runtime ignores the abort', async () => {
    let signal: AbortSignal | null = null
    const asked = withLimit('/choice', 1000, (s) => {
      signal = s
      return new Promise<string>(() => undefined)
    })
    const failed = expect(asked).rejects.toBeInstanceOf(HubTimeout)
    vi.advanceTimersByTime(1000)
    await failed
    expect(signal).toMatchObject({ aborted: true })
  })

  it('an answer in time leaves no timer behind', async () => {
    await expect(withLimit('/choice', 1000, async () => 'yes')).resolves.toBe('yes')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('every call of the hub client has the limit', async () => {
    vi.stubGlobal('fetch', () => new Promise(() => undefined))
    const seen: { api: LanguageApi | null } = { api: null }
    const Probe = (): null => {
      seen.api = useLanguageApi()
      return null
    }
    render(createElement(Probe))
    const failed = expect(seen.api?.sendOps('it-de', [])).rejects.toBeInstanceOf(HubTimeout)
    vi.advanceTimersByTime(HUB_LIMIT_MS)
    await failed
  })
})
