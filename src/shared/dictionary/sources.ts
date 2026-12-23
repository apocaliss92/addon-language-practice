/**
 * Where the dictionary data comes from and under which licence, as the app's sources page shows it and as
 * every pack carries it. The licence was read on https://www.wikdict.com/page/download: "you can download
 * the dictionaries in different formats and use them according to the Creative Commons BY-SA license",
 * linked to version 4.0, with "Data from Wiktionary via DBnary licensed under the Creative Commons
 * Attribution-ShareAlike License". A pack is an adaptation of that data, so it is under the same licence.
 */
import { z } from 'zod'

export const DictionarySourceSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string(),
  /** Where the source itself takes its data from. */
  origin: z.string(),
  /** The pages of that origin, to link. */
  originLinks: z.array(z.object({ name: z.string(), url: z.string() })),
  licence: z.string(),
  licenceName: z.string(),
  licenceUrl: z.string(),
  /** The credit line to show as it is. */
  credit: z.string(),
  /** What was changed, which the licence asks to say. */
  changes: z.string(),
})
export type DictionarySource = z.infer<typeof DictionarySourceSchema>

export const WIKDICT_SOURCE: DictionarySource = {
  id: 'wikdict',
  name: 'WikDict',
  url: 'https://www.wikdict.com',
  origin: 'Wiktionary (https://www.wiktionary.org), via DBnary (https://kaiko.getalp.org/about-dbnary/)',
  originLinks: [
    { name: 'Wiktionary', url: 'https://www.wiktionary.org' },
    { name: 'DBnary', url: 'https://kaiko.getalp.org/about-dbnary/' },
  ],
  licence: 'CC BY-SA 4.0',
  licenceName: 'Creative Commons Attribution-ShareAlike 4.0 International',
  licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  credit: 'Dictionary data: WikDict (wikdict.com), from Wiktionary via DBnary, licensed CC BY-SA 4.0.',
  changes:
    'Reduced to headword, part of speech, gender, principal forms, translations and an index of inflected forms. Left out: affixes and symbols, headwords over 60 characters, names translated only by themselves, entries whose every sense is marked vulgar, a translation the dictionary of its own language does not know when the same sense has one it knows, and the words and translations of a short reviewed list of errors. Senses marked as no longer in use are moved last and flagged. The result is distributed under the same licence.',
}

export const DICTIONARY_SOURCES: readonly DictionarySource[] = [WIKDICT_SOURCE]

/** The text of the licence file written beside a pack. */
export function packLicenceText(pack: string, sourceDate: string): string {
  const s = WIKDICT_SOURCE
  return [
    `Dictionary pack ${pack}`,
    '',
    `Source: ${s.name} (${s.url}), files of ${sourceDate}.`,
    `Origin of the data: ${s.origin}.`,
    `Licence: ${s.licenceName} (${s.licence}), ${s.licenceUrl}`,
    '',
    `Changes: ${s.changes}`,
    '',
    'You may copy and redistribute this pack and adapt it, also commercially, as long as you give this credit,',
    'link the licence, say what you changed, and distribute your version under the same licence.',
    '',
  ].join('\n')
}

/** The version of the pack format: the tables and columns of `src/dictionary-build/pack.ts`. */
export const PACK_FORMAT = 3
