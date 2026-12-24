/** Downloading a unit to the phone: when it may start, what state it is in, how big it is. Pure. */
import type { KitNetwork } from '@dominevo/viewer-kit'
import { levelIdOf, type Catalog, type CatalogLevel, type LevelContent } from '../../shared/content-schema.js'
import type { UnitStatus } from './download-queue.js'
import type { UnitGap } from './path.js'

export type LinkKind = KitNetwork['kind']
export type DownloadState = 'on-phone' | 'not-on-phone' | 'downloading' | 'queued' | 'waiting-wifi' | 'needs-network' | 'unknown'

/** A download is for Wi-Fi or a cable: a cellular link, an unknown one and no link all wait. */
export function canDownloadOn(link: LinkKind | null): boolean {
  return link === 'wifi' || link === 'ethernet'
}

export function downloadState(input: { readonly status: UnitStatus; readonly active: boolean; readonly queued: boolean; readonly link: LinkKind | null }): DownloadState {
  if (input.status === 'kept') return 'on-phone'
  if (input.active) return 'downloading'
  if (input.queued && input.link !== 'offline') return canDownloadOn(input.link) ? 'queued' : 'waiting-wifi'
  if (input.status === 'unknown') return 'unknown'
  return input.link === 'offline' ? 'needs-network' : 'not-on-phone'
}

export interface UnitSize {
  readonly id: string
  readonly hash: string
  readonly bytes: number
}

/** The units of a list that are not on the phone, and what they weigh together. */
export function missingOf(units: readonly UnitSize[], kept: ReadonlySet<string>): { readonly units: readonly UnitSize[]; readonly bytes: number } {
  const missing = units.filter((unit) => !kept.has(unit.hash))
  return { units: missing, bytes: missing.reduce((sum, unit) => sum + unit.bytes, 0) }
}

/** `0,6 MB`: one decimal at most, the language's decimal mark, never `0 MB` for a file that has bytes. */
export function formatMegabytes(bytes: number, locale: string): string {
  const mb = bytes / 1_000_000
  const rounded = bytes > 0 && mb < 0.1 ? 0.1 : mb
  return `${rounded.toLocaleString(locale, { maximumFractionDigits: 1 })} MB`
}

/** A unit the hub lists, named as the downloads need it. */
export interface UnitRef {
  readonly entry: CatalogLevel
  readonly id: string
  readonly hash: string
  readonly bytes: number
  readonly title: string
}

/** Every unit of the pair's levels, titled from what was read (a unit that was not read is titled from its gap, else by its id). */
export function unitRefsOf(catalog: Catalog | null, pair: string | null, modules: readonly LevelContent[], gaps: Readonly<Record<string, readonly UnitGap[]>>): readonly UnitRef[] {
  if (catalog === null || pair === null) return []
  return catalog.levels
    .filter((entry) => entry.pair === pair)
    .flatMap((entry) => {
      const levelId = levelIdOf(entry.pair, entry.level)
      const read = modules.find((m) => m.id === levelId)?.units ?? []
      const left = gaps[levelId] ?? []
      const stories = catalog.stories.find((s) => s.pair === pair)?.files ?? []
      /** A unit brings the stories placed after it. */
      const weight = (id: string): number => stories.filter((s) => s.after === id).reduce((sum, s) => sum + s.bytes, 0)
      return entry.units.map((unit) => ({ entry, id: unit.id, hash: unit.hash, bytes: unit.bytes + weight(unit.id), title: read.find((u) => u.id === unit.id)?.title ?? left.find((g) => g.id === unit.id)?.title ?? unit.id }))
    })
}
