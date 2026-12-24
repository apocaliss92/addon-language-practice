import { createElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fire, render } from '../../test-kit/render.js'
import { host } from '../../test-kit/viewer-kit.js'
import { resetWorld } from '../../test-kit/world.js'
import { SourcesScreen } from '../SourcesScreen.js'

vi.mock('react', async (original) => (await import('../../test-kit/hooks.js')).reactWithTestHooks(original))
vi.mock('../../practice.js', async () => ({ usePractice: (await import('../../test-kit/world.js')).practiceOfWorld }))

describe('the Sources page', () => {
  it('offers the pages of a source as links, each named and with its address, and opens the one pressed', async () => {
    resetWorld()
    const screen = render(createElement(SourcesScreen, { onBack: () => undefined }))
    await screen.settle()
    const links = screen.nodes().filter((node) => String(node.props['testID']).startsWith('source-link-'))
    expect(links.map((node) => node.props['testID'])).toEqual(['source-link-site', 'source-link-origin-0', 'source-link-origin-1', 'source-link-licence'])
    for (const link of links) expect(link.props['accessibilityRole']).toBe('link')
    const licence = screen.get('source-link-licence')
    expect(licence.props['accessibilityLabel']).toBe('Licenza · CC BY-SA 4.0')
    expect(screen.text()).toContain('https://creativecommons.org/licenses/by-sa/4.0/')
    fire(licence, 'onPress')
    expect(host.opened).toEqual(['https://creativecommons.org/licenses/by-sa/4.0/'])
  })
})
