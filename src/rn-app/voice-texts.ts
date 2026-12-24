import type { UnavailableReason } from './model/today/activities.js'
import { splitPair, type Language } from '../shared/content-schema.js'
import { usePractice } from './practice.js'
import { useAppT } from './use-t.js'
import type { Translate } from './i18n/index.js'

/** The words that name the learned language in the voice texts: "tedesca" for a voice, "il tedesco" for the language. */
export type VoiceWords = {
  /** Names the voice: "German" / "tedesca". */
  readonly voice: string
  /** Names the language: "German" / "il tedesco". */
  readonly language: string
  /** Names the keyboard as the phone's settings list it: "German" / "Tedesco". */
  readonly keyboard: string
}

export function voiceWordsOf(t: Translate, language: Language | null): VoiceWords {
  return language === null ? { voice: '', language: '', keyboard: '' } : { voice: t(`voice.adjective.${language}`), language: t(`voice.language.${language}`), keyboard: t(`voice.keyboard.${language}`) }
}

/** The language the active course teaches, or null with no course. */
export function useLearnedLanguage(): Language | null {
  const { pair } = usePractice()
  return pair === null ? null : (splitPair(pair)?.to ?? null)
}

export interface ReasonTexts {
  /** The sentence that says why an activity cannot run here. */
  readonly reason: (reason: UnavailableReason) => string
  /** The short word on the right of its row. */
  readonly value: (reason: UnavailableReason) => string
}

/** The texts of the reasons an activity is unavailable, for the language of the course. */
export function useReasonTexts(): ReasonTexts {
  const t = useAppT()
  const words = voiceWordsOf(t, useLearnedLanguage())
  return {
    reason: (reason) => t(`voice.reason.${reason}`, words),
    value: (reason) => {
      switch (reason) {
        case 'checking':
          return t('voice.value.checking')
        case 'voice-missing':
          return t('voice.value.install')
        case 'permission-denied':
          return t('voice.value.settings')
        case 'voice-unsupported':
        case 'not-recognised':
          return t('activities.unavailable')
      }
    },
  }
}
