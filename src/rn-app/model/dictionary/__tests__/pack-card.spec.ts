import { describe, expect, it } from 'vitest'
import { PACK_FAILURES, type PackJob, type PackStatus } from '../../../../shared/dictionary/download.js'
import { translatorFor } from '../../../i18n/index.js'
import { installedCardOf, megabytes, packCardOf, packPolls, packRemoveConfirmOf } from '../pack-card.js'

const status = (job: PackJob, installed = false, update = false, canRemove = true): PackStatus => ({ pair: 'it-de', installed, update, job, canRemove })

describe('the card of the full dictionary', () => {
  it('is not there when the packs answer or the hub has not said, and asks first when they do not', () => {
    expect(packCardOf(null, 'it')).toBeNull()
    expect(packCardOf(status({ kind: 'idle' }, true), 'it')).toBeNull()
    expect(packCardOf(status({ kind: 'idle' }), 'it')).toEqual({ kind: 'ask' })
  })

  it('says the size before the download and how far the download is', () => {
    expect(packCardOf(status({ kind: 'looking' }), 'it')).toEqual({ kind: 'looking' })
    expect(packCardOf(status({ kind: 'offered', bytes: 42_041_344 }), 'it')).toEqual({ kind: 'confirm', size: '42,0 MB', update: false })
    expect(packCardOf(status({ kind: 'offered', bytes: 42_041_344 }), 'en')).toEqual({ kind: 'confirm', size: '42.0 MB', update: false })
    expect(packCardOf(status({ kind: 'offered', bytes: 0 }), 'it')).toEqual({ kind: 'confirm', size: null, update: false })
    expect(packCardOf(status({ kind: 'running', received: 10_510_336, bytes: 42_041_344 }), 'it')).toEqual({ kind: 'running', received: '10,5 MB', size: '42,0 MB', percent: 25 })
    expect(packCardOf(status({ kind: 'running', received: 0, bytes: 0 }), 'it')).toEqual({ kind: 'running', received: '0,0 MB', size: '0,0 MB', percent: 100 })
    // A download of new packs over installed ones is shown too.
    expect(packCardOf(status({ kind: 'running', received: 0, bytes: 10 }, true), 'it')?.kind).toBe('running')
  })

  it('names the failure: trying again starts afresh, whatever step failed', () => {
    expect(packCardOf(status({ kind: 'failed', reason: 'checksum' }), 'it')).toEqual({ kind: 'failed', reason: 'checksum' })
    expect(packCardOf(status({ kind: 'failed', reason: 'network' }, true, true), 'it')).toEqual({ kind: 'failed', reason: 'network' })
  })

  it('offers a newer dictionary over the installed one, and says the installed one keeps answering', () => {
    expect(packCardOf(status({ kind: 'idle' }, true, true), 'it')).toEqual({ kind: 'update' })
    // One direction answers from an old pack and the other from none: it is still the first download.
    expect(packCardOf(status({ kind: 'idle' }, false, true), 'it')).toEqual({ kind: 'ask' })
    expect(packCardOf(status({ kind: 'offered', bytes: 10_301_440 }, true, true), 'en')).toEqual({ kind: 'confirm', size: '10.3 MB', update: true })
  })

  it('has a card of the installed dictionary only while the hub is not busy with it, and asks before it is removed', () => {
    expect(installedCardOf(null)).toBeNull()
    expect(installedCardOf(status({ kind: 'idle' }))).toBeNull()
    expect(installedCardOf(status({ kind: 'idle' }, true))).toEqual({ kind: 'installed', canRemove: true })
    expect(installedCardOf(status({ kind: 'idle' }, true, true))).toEqual({ kind: 'installed', canRemove: true })
    // Whether it may be removed is the hub's word, carried as it came.
    expect(installedCardOf(status({ kind: 'idle' }, true, false, false))).toEqual({ kind: 'installed', canRemove: false })
    expect(installedCardOf(status({ kind: 'running', received: 0, bytes: 1 }, true, true))).toBeNull()
    expect(packRemoveConfirmOf(translatorFor('it'))).toEqual({ title: 'Rimuovere il dizionario completo?', message: translatorFor('it')('dict.pack.removeBody'), confirmLabel: 'Rimuovi dal server', cancelLabel: 'Annulla', destructive: true })
    expect(packRemoveConfirmOf(translatorFor('en')).confirmLabel).toBe('Remove from the server')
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
