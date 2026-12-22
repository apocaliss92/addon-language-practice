import type { Translate } from './i18n/translate.js'

/** `<base>.one` for 1 and `<base>.other` for everything else, both with `{{n}}`. */
export const plural = (t: Translate, base: string, n: number): string => t(`${base}.${n === 1 ? 'one' : 'other'}`, { n })
