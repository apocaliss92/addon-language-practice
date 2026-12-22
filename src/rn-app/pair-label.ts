import type { Translate } from './i18n/translate.js'

/** `en-it` as the sentence the person reads: "English to Italian". */
export function pairLabel(pair: string, t: Translate): string {
  const [from = '', to = ''] = pair.split('-')
  return t('pair.label', { from: t(`lang.${from}`), to: t(`lang.${to}`) })
}
