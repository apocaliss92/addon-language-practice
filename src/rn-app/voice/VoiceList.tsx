import { useState } from 'react'
import { Text, View } from 'react-native'
import { Section, type SpeakStatus } from '@dominevo/viewer-kit'
import { Row } from '../kit.js'
import type { Language } from '../../shared/content-schema.js'
import { regionKeyOf, sampleFailuresAfter, sampleOf } from '../model/voice/sample.js'
import { automaticOf, type VoiceRow } from '../model/voice/voices.js'
import { Notice } from '../path/Notice.js'
import { useTheme } from '../theme.js'
import type { Translate } from '../i18n/index.js'
import { useAppT } from '../use-t.js'
import { useVoice } from '../voice.js'
import { ListenButton } from './ListenButton.js'

/** Where in the app a sample is played from: it goes to the log with each play. */
const PLACE = 'settings.sample'
/** The row of "Automatic" in the list of failed samples: no voice has this id. */
const AUTOMATIC_ROW = ''

/** A voice in words: the region it speaks, its kind, and where it comes from (today only the phone). */
function describe(row: VoiceRow, t: Translate): string {
  const key = regionKeyOf(row.region)
  const region = key === null ? row.region : t(key)
  return [region, t(`voice.kind.${row.kind}`), t(`voice.source.${row.source}`)].filter((part) => part !== null && part !== '').join(' · ')
}

/**
 * The voices this phone has for the language of the course: "Automatic" first, saying which voice it means now, then the
 * voices best first, the synthetic ones in a folded group of their own. Pressing a row makes it the voice of the whole app on this phone; the
 * button on its right only plays the sample sentence with that voice. Draws nothing until the phone has listed a voice.
 */
export function VoiceList({ language }: { readonly language: Language }): React.JSX.Element | null {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  const { voices } = useVoice()
  const { rows, resolved, choose } = voices
  const natural = rows.filter((row) => row.kind !== 'synthetic')
  const synthetic = rows.filter((row) => row.kind === 'synthetic')
  const picked = resolved.mode === 'picked' ? resolved.voiceId : null
  const automatic = automaticOf(rows)
  if (automatic === null) return null
  const sample = sampleOf(language)
  // The rows whose sample the phone could not read: each says so in place of its description, until it plays.
  const [failed, setFailed] = useState<readonly string[]>([])
  const heard = (row: string) => (status: SpeakStatus): void => setFailed((before) => sampleFailuresAfter(before, row, status))
  const detail = (row: string, text: string): string => (failed.includes(row) ? t('voice.list.sampleFailed') : text)
  const rowOf = (row: VoiceRow, last: boolean): React.JSX.Element => (
    <Row
      key={row.voice.id}
      label={row.voice.name}
      description={detail(row.voice.id, describe(row, t))}
      selected={picked === row.voice.id}
      // save-discard: the voice is a preference of this phone only, and the operator asked for a tap that picks it at once.
      onPress={() => choose(row.voice.id)}
      right={<ListenButton text={sample} place={PLACE} voiceId={row.voice.id} onStatus={heard(row.voice.id)} testID={`voice-play-${row.voice.id}`} />}
      last={last}
      testID={`voice-row-${row.voice.id}`}
    />
  )
  return (
    <>
      {resolved.fallback === null ? null : <Notice icon="info" text={t('voice.list.gone')} testID="voice-gone" />}
      <View style={{ gap: spacing.md }}>
        <Section title={t('voice.list.title')}>
          <Row
            label={t('voice.list.automatic')}
            description={detail(AUTOMATIC_ROW, t('voice.list.automaticNow', { name: automatic.voice.name, detail: describe(automatic, t) }))}
            selected={picked === null}
            // save-discard: the voice is a preference of this phone only, and the operator asked for a tap that picks it at once.
            onPress={() => choose(null)}
            right={<ListenButton text={sample} place={PLACE} voiceId={automatic.voice.id} onStatus={heard(AUTOMATIC_ROW)} testID="voice-play-automatic" />}
            last={natural.length === 0}
            testID="voice-automatic"
          />
          {natural.map((row, i) => rowOf(row, i === natural.length - 1))}
        </Section>
        <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t('voice.list.sample', { text: sample })}</Text>
      </View>
      {synthetic.length === 0 ? null : (
        // Folded until asked for, unless the voice in use is inside.
        <Section title={t('voice.list.synthetic')} collapsible defaultCollapsed={!synthetic.some((row) => row.voice.id === picked)} titleValue={String(synthetic.length)} testID="voice-synthetic">
          {synthetic.map((row, i) => rowOf(row, i === synthetic.length - 1))}
        </Section>
      )}
      <Notice icon="info" text={t('voice.list.better')} testID="voice-better" />
    </>
  )
}
