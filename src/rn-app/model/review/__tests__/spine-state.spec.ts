import { describe, expect, it } from 'vitest'
import { spineViewOf, type SpineAnswer } from '../spine-state.js'

const ready = (pair: string): SpineAnswer => ({ pair, kind: 'ready', byTag: new Map([['t', 'Label']]) })

describe('the grammar spine the screen sees', () => {
  it('has nothing before an answer and with no pair', () => {
    expect(spineViewOf(null, 'it-de')).toEqual({ labels: new Map(), failed: false })
    expect(spineViewOf(ready('it-de'), null).labels.size).toBe(0)
  })
  it('gives the labels of the pair it answered for', () => {
    expect(spineViewOf(ready('it-de'), 'it-de').labels.get('t')).toBe('Label')
  })
  it('never shows the answer of another pair: a switch starts empty again, and a late answer is ignored', () => {
    expect(spineViewOf(ready('it-de'), 'en-it')).toEqual({ labels: new Map(), failed: false })
    expect(spineViewOf({ pair: 'it-de', kind: 'failed' }, 'en-it').failed).toBe(false)
  })
  it('says a failure for the pair it failed for', () => {
    expect(spineViewOf({ pair: 'it-de', kind: 'failed' }, 'it-de')).toEqual({ labels: new Map(), failed: true })
  })
})
