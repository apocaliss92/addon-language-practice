import { Section } from '@dominevo/viewer-kit'
import { Row } from '../kit.js'
import { useAppT } from '../use-t.js'
import type { VoiceWords } from '../voice-texts.js'

/** What to turn on so the phone can listen, on an iPhone and on Android. The phone does not say which part is missing, so both parts are named. */
export function ReadySteps({ words }: { readonly words: VoiceWords }): React.JSX.Element {
  const t = useAppT()
  return (
    <Section>
      <Row icon="smartphone" label="iPhone" description={t('voice.notReady.ios', words)} testID="ready-ios" />
      <Row icon="smartphone" label="Android" description={t('voice.notReady.android', words)} last testID="ready-android" />
    </Section>
  )
}
