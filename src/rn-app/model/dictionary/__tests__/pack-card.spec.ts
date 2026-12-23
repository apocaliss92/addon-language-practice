import { describe, expect, it } from 'vitest'
import { PACK_FAILURES, type PackJob, type PackStatus } from '../../../../shared/dictionary/download.js'
import { translatorFor } from '../../../i18n/index.js'
import { megabytes, packCardOf, packPolls } from '../pack-card.js'

const status = (job: PackJob, installed = false): PackStatus => ({ pair: 'it-de', installed, job })

describe('the card of the full dictionary', () => {
  it('is not there when the packs answer or the hub has not said, and asks first when they do not', () => {
    expect(packCardOf(null, 'it')).toBeNull()
    expect(packCardOf(status({ kind: 'idle' }, true), 'it')).toBeNull()
    expect(packCardOf(status({ kind: 'idle' }), 'it')).toEqual({ kind: 'ask' })
  })

  it('says the size before the download and how far the download is', () => {
    expect(packCardOf(status({ kind: 'looking' }), 'it')).toEqual({ kind: 'looking' })
    expect(packCardOf(status({ kind: 'offered', bytes: 42_041_344 }), 'it')).toEqual({ kind: 'confirm', size: '42,0 MB' })
    expect(packCardOf(status({ kind: 'offered', bytes: 42_041_344 }), 'en')).toEqual({ kind: 'confirm', size: '42.0 MB' })
    expect(packCardOf(status({ kind: 'offered', bytes: 0 }), 'it')).toEqual({ kind: 'confirm', size: null })
    expect(packCardOf(status({ kind: 'running', received: 10_510_336, bytes: 42_041_344 }), 'it')).toEqual({ kind: 'running', received: '10,5 MB', size: '42,0 MB', percent: 25 })
    expect(packCardOf(status({ kind: 'running', received: 0, bytes: 0 }), 'it')).toEqual({ kind: 'running', received: '0,0 MB', size: '0,0 MB', percent: 100 })
    // A download of new packs over installed ones is shown too.
    expect(packCardOf(status({ kind: 'running', received: 0, bytes: 10 }, true), 'it')?.kind).toBe('running')
  })

  it('names the failure and the step to ask again', () => {
    expect(packCardOf(status({ kind: 'failed', step: 'download', reason: 'checksum' }), 'it')).toEqual({ kind: 'failed', reason: 'checksum', retry: 'download' })
    expect(packCardOf(status({ kind: 'failed', step: 'offer', reason: 'network' }), 'it')).toEqual({ kind: 'failed', reason: 'network', retry: 'offer' })
  })

  it('has a text for every failure, in Italian and in English', () => {
    for (const lang of ['it', 'en'] as const) {
      const t = translatorFor(lang)
      for (const reason of PACK_FAILURES) expect(t(`dict.pack.failed.${reason}`)).not.toBe(`dict.pack.failed.${reason}`)
    }
  })

  it('reads the hub again only while the hub is at work', () => {
    expect(packPolls(null)).toBe(false)
    expect(packPolls(status({ kind: 'idle' }))).toBe(false)
    expect(packPolls(status({ kind: 'offered', bytes: 1 }))).toBe(false)
    expect(packPolls(status({ kind: 'looking' }))).toBe(true)
    expect(packPolls(status({ kind: 'running', received: 0, bytes: 1 }))).toBe(true)
    expect(megabytes(1_500_000, 'en')).toBe('1.5 MB')
  })
})
