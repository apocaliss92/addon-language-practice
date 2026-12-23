import type { SpeechVoice } from '@dominevo/viewer-kit'

/** How good a voice is, best first. The kit's `quality` merges premium into enhanced; the id's family tells them apart. */
export const VOICE_KINDS = ['premium', 'enhanced', 'standard', 'synthetic'] as const
export type VoiceKind = (typeof VOICE_KINDS)[number]

/** Where a voice comes from. Only the phone has voices today; a voice made elsewhere gets its own member here. */
export type VoiceSource = 'phone'

export interface VoiceRow {
  readonly voice: SpeechVoice
  readonly kind: VoiceKind
  /** The region of the voice's language (`DE`, `AT`), or null when its tag names none. */
  readonly region: string | null
  /** The voice speaks exactly the tag of the course (`de-DE`), not another region of the language. */
  readonly exact: boolean
  readonly source: VoiceSource
}

const SYNTHETIC_FAMILIES = ['.eloquence.', '.speech.synthesis.voice.'] as const

/** The kind from the family in the id; an id with no family (Android) is read from the quality. */
export function kindOf(voice: SpeechVoice): VoiceKind {
  if (voice.id.includes('.voice.premium.')) return 'premium'
  if (voice.id.includes('.voice.enhanced.')) return 'enhanced'
  if (SYNTHETIC_FAMILIES.some((family) => voice.id.includes(family))) return 'synthetic'
  return voice.quality === 'enhanced' ? 'enhanced' : 'standard'
}

const partsOf = (tag: string): readonly string[] => tag.replaceAll('_', '-').split('-')

/** The region of a BCP 47 tag: its two-letter part after the language. */
export function regionOf(tag: string): string | null {
  const region = partsOf(tag)
    .slice(1)
    .find((part) => /^[A-Za-z]{2}$/.test(part))
  return region === undefined ? null : region.toUpperCase()
}

const sameTag = (a: string, b: string): boolean => partsOf(a).join('-').toLowerCase() === partsOf(b).join('-').toLowerCase()

/** The phone's voices for the course's tag, best first: the exact region, then the kind, then the order of the phone's list. */
export function rankVoices(voices: readonly SpeechVoice[], tag: string): readonly VoiceRow[] {
  const seen = new Set<string>()
  const rows: VoiceRow[] = []
  for (const voice of voices) {
    if (seen.has(voice.id)) continue
    seen.add(voice.id)
    rows.push({ voice, kind: kindOf(voice), region: regionOf(voice.language), exact: sameTag(voice.language, tag), source: 'phone' })
  }
  const rank = (row: VoiceRow): number => (row.exact ? 0 : VOICE_KINDS.length) + VOICE_KINDS.indexOf(row.kind)
  // The sort is stable, so two voices of one rank keep the order of the phone's list.
  return rows.toSorted((a, b) => rank(a) - rank(b))
}

/** The voice "automatic" means: the first of the ranking. The host does not say which one it would pick, so the app picks by this rule and names it. */
export const automaticOf = (rows: readonly VoiceRow[]): VoiceRow | null => rows[0] ?? null

export interface VoiceFallback {
  readonly reason: 'not-installed'
  /** The voice that was chosen and is gone. */
  readonly wanted: string
}

export interface ResolvedVoice {
  /** What the learner asked for and is getting: `picked` only while the picked voice is the one used. */
  readonly mode: 'automatic' | 'picked'
  /** The voice handed to the phone, or null when the phone is left to choose (it listed none, or has not answered yet). */
  readonly voiceId: string | null
  readonly fallback: VoiceFallback | null
}

/**
 * The voice the app speaks with. `choice` is the stored voice id, null for automatic; `listed` is false until the phone
 * has answered with its voices, and until then a picked voice is not called missing.
 */
export function resolveVoice(choice: string | null, rows: readonly VoiceRow[], listed: boolean): ResolvedVoice {
  if (!listed) return { mode: choice === null ? 'automatic' : 'picked', voiceId: null, fallback: null }
  const automatic = automaticOf(rows)?.voice.id ?? null
  if (choice === null) return { mode: 'automatic', voiceId: automatic, fallback: null }
  if (rows.some((row) => row.voice.id === choice)) return { mode: 'picked', voiceId: choice, fallback: null }
  return { mode: 'automatic', voiceId: automatic, fallback: { reason: 'not-installed', wanted: choice } }
}

/** The stored choice: a voice id, or null (automatic) for nothing stored. */
export function parseChoice(stored: string | null): string | null {
  const id = stored?.trim() ?? ''
  return id === '' ? null : id
}

/** The key the choice is kept under on this phone: one per language tag. */
export const choiceKey = (tag: string): string => `voice-choice:${tag}`

/** A text that changes when the list of voices does (an id or its kind), whatever the order. */
export const voicesSignature = (rows: readonly VoiceRow[]): string =>
  rows
    .map((row) => `${row.voice.id}=${row.kind}`)
    .toSorted()
    .join('|')
