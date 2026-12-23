import type { SpeakStatus } from '@dominevo/viewer-kit'
import type { Language } from '../../../shared/content-schema.js'

/** The short sentence every voice reads in the settings, in the language it speaks: the same for all, so the voices compare. */
const SAMPLES: Readonly<Record<Language, string>> = {
  nl: 'Goedemorgen, hoe gaat het met je?',
  de: 'Guten Morgen, wie geht es dir?',
  en: 'Good morning, how are you today?',
  it: 'Buongiorno, come stai oggi?',
}

export const sampleOf = (language: Language): string => SAMPLES[language]

/** The regions the app has a name for; any other is shown as its code. */
export const NAMED_REGIONS: readonly string[] = ['NL', 'BE', 'DE', 'AT', 'CH', 'GB', 'US', 'AU', 'IE', 'IN', 'ZA', 'CA', 'IT']

/** The translation key of a region's name, or null when the app has none and the code itself is shown. */
export const regionKeyOf = (region: string | null): string | null => (region !== null && NAMED_REGIONS.includes(region) ? `voice.region.${region}` : null)

/**
 * The rows of the voice page whose sample failed, after one more play: a play the phone could not make (an error, the
 * sound taken by something else) marks its row; one that was heard, or stopped by the listener, clears it.
 */
export function sampleFailuresAfter(failed: readonly string[], row: string, status: SpeakStatus): readonly string[] {
  const others = failed.filter((id) => id !== row)
  return status === 'error' || status === 'busy' ? [...others, row] : others
}
