/**
 * The id formats of the content. An id names a thing, never its position, and is the same in every file
 * that mentions it.
 *
 * - A word's id is its lemma, `hund`. Only when the SAME lemma has another sense in the pair does a sense
 *   follow it: `bank-geld` and `bank-sitz`. The first sense keeps the bare id (a published id never moves),
 *   every later one needs a `-<sense>` suffix, so a lemma with one sense never carries one.
 * - A phrase or an idiom has a free slug (its term can be a whole sentence).
 * - A lesson is a slug; an exercise is `<lesson>-<slug>`; a placement exercise is `placement-<slug>`.
 */
const ASCII_FOLD: Readonly<Record<string, string>> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ł: 'l' }

/** A lemma as an id: lower case, ä ö ü ß spelled out, other accents dropped, anything else a hyphen. */
export function lemmaSlug(term: string): string {
  const spelled = term.normalize('NFC').toLowerCase().replace(/[äöüßæœøđł]/g, (c) => ASCII_FOLD[c] ?? c)
  return spelled
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Whether `id` is the slug of `term`, or the slug with a `-<sense>` after it. */
export function wordIdMatches(id: string, term: string): boolean {
  const slug = lemmaSlug(term)
  return slug !== '' && (id === slug || id.startsWith(`${slug}-`))
}

/** Whether an id is the bare slug of the lemma (no sense suffix). */
export const isBareWordId = (id: string, term: string): boolean => id === lemmaSlug(term)

export const PLACEMENT_PREFIX = 'placement-'

/** The prefix every exercise id of a lesson starts with. */
export const exercisePrefix = (lessonId: string): string => `${lessonId}-`
