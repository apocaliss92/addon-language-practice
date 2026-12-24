import { readFileSync } from 'node:fs'
import { UnitFileSchema, levelIdOf, type Catalog, type LevelContent } from '../../../shared/content-schema.js'
import { describe, expect, it } from 'vitest'
import { canDownloadOn, downloadState, formatMegabytes, missingOf, unitRefsOf } from '../downloads.js'

describe('downloading a unit', () => {
  it('downloads only over Wi-Fi or a cable, never on a cellular or unknown link', () => {
    expect(canDownloadOn('wifi')).toBe(true)
    expect(canDownloadOn('ethernet')).toBe(true)
    expect(canDownloadOn('cellular')).toBe(false)
    expect(canDownloadOn('other')).toBe(false)
    expect(canDownloadOn('offline')).toBe(false)
    expect(canDownloadOn(null)).toBe(false)
  })

  it('names the state of a unit: on the phone, downloading, queued, waiting for Wi-Fi, needing the network, unknown, or just not there', () => {
    const base = { status: 'absent' as const, active: false, queued: false, link: 'wifi' as const }
    expect(downloadState({ ...base, status: 'kept' })).toBe('on-phone')
    expect(downloadState({ ...base, active: true, queued: true })).toBe('downloading')
    expect(downloadState({ ...base, queued: true })).toBe('queued')
    expect(downloadState({ ...base, queued: true, link: 'cellular' })).toBe('waiting-wifi')
    expect(downloadState({ ...base, link: 'offline' })).toBe('needs-network')
    expect(downloadState(base)).toBe('not-on-phone')
    expect(downloadState({ ...base, status: 'unknown' })).toBe('unknown')
  })

  it('a unit on the phone is on the phone whatever the link; an unread one is never shown as absent', () => {
    expect(downloadState({ status: 'kept', active: false, queued: false, link: 'offline' })).toBe('on-phone')
    expect(downloadState({ status: 'unknown', active: false, queued: false, link: 'offline' })).toBe('unknown')
  })

  it('lists the units of a level that are not on the phone, with their size', () => {
    const units = [
      { id: 'a', hash: 'h1', bytes: 100 },
      { id: 'b', hash: 'h2', bytes: 250 },
    ]
    expect(missingOf(units, new Set(['h1']))).toEqual({ units: [units[1]], bytes: 250 })
    expect(missingOf(units, new Set(['h1', 'h2']))).toEqual({ units: [], bytes: 0 })
  })

  it('writes a size in megabytes with the language decimal mark, and says less than a tenth as 0,1', () => {
    expect(formatMegabytes(600_000, 'it')).toBe('0,6 MB')
    expect(formatMegabytes(600_000, 'en')).toBe('0.6 MB')
    expect(formatMegabytes(7_000_000, 'it')).toBe('7 MB')
    expect(formatMegabytes(1_000, 'it')).toBe('0,1 MB')
  })
})

describe('the units of a pair', () => {
  const entry = (level: 'A1' | 'A2', pair: string): Catalog['levels'][number] => ({
    pair, from: 'en', to: 'it', level, title: level, version: '1', index: { bytes: 1, hash: '0000000000000001' },
    units: [{ id: `${level}-one`, bytes: 600_000, hash: `${level}aaaaaaaaaaaaaa`, lessons: 1, exercises: 1, items: 1 }], idioms: null,
  })
  const catalog: Catalog = { schemaVersion: 2, generatedAt: 'x', levels: [entry('A1', 'en-it'), entry('A2', 'en-it'), entry('A1', 'de-it')], placements: [], grammars: [], stories: [] }
  const unit = UnitFileSchema.parse(JSON.parse(readFileSync(new URL('../../../../content/en-it/a1/meeting-people.json', import.meta.url), 'utf8')))
  const read: LevelContent = { id: levelIdOf('en-it', 'A1'), from: 'en', to: 'it', level: 'A1', title: 'A1', version: '1', units: [{ ...unit, id: 'A1-one', title: 'Meeting people' }] }

  it('lists the active pair only, titled from what was read, from the gap, else by id', () => {
    const refs = unitRefsOf(catalog, 'en-it', [read], { [levelIdOf('en-it', 'A2')]: [{ id: 'A2-one', title: 'At the doctor', position: 0, reason: 'unreachable' }] })
    expect(refs.map((r) => [r.id, r.title, r.bytes])).toEqual([['A1-one', 'Meeting people', 600_000], ['A2-one', 'At the doctor', 600_000]])
    expect(unitRefsOf(catalog, 'en-it', [], {}).map((r) => r.title)).toEqual(['A1-one', 'A2-one'])
    expect(unitRefsOf(null, 'en-it', [], {})).toEqual([])
  })

  it('weighs a unit with the stories placed after it, of its own pair only', () => {
    const story = (id: string, after: string, bytes: number): Catalog['stories'][number]['files'][number] => ({ id, after, level: 'A1', bytes, hash: `${id}aaaaaaaaaaaaaaaa`.slice(0, 16) })
    const index = { bytes: 9_000, hash: '0000000000000002' }
    const withStories: Catalog = {
      ...catalog,
      stories: [
        { pair: 'en-it', index, files: [story('one', 'A1-one', 20_000), story('two', 'A1-one', 5_000), story('three', 'elsewhere', 70_000)] },
        { pair: 'de-it', index, files: [story('four', 'A1-one', 300_000)] },
      ],
    }
    expect(unitRefsOf(withStories, 'en-it', [], {}).map((r) => [r.id, r.bytes])).toEqual([['A1-one', 625_000], ['A2-one', 600_000]])
    expect(unitRefsOf(withStories, 'de-it', [], {}).map((r) => [r.id, r.bytes])).toEqual([['A1-one', 900_000]])
  })
})
