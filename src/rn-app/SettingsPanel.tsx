import { useState } from 'react'
import { View } from 'react-native'
import { EmptyState, KitScreenScroll, ScreenToolbar, SelectRow, Section, ToggleRow, useKitLanguage, useKitTheme } from '@dominevo/viewer-kit'
import { Row, SaveDiscardBar } from './kit.js'
import { setReminder } from '../shared/progress.js'
import { reminderTimes } from './model/stored.js'
import { deviceTimeZone } from '../shared/time-zone.js'
import { usePractice } from './practice.js'
import { formatMegabytes, missingOf } from './model/downloads.js'
import { useExtraLesson } from './extra-lesson.js'
import { DownloadsScreen } from './path/DownloadsScreen.js'
import { usePushedScreen } from './pushed-screen.js'
import { ReviewSettings } from './today/ReviewSettings.js'
import { useReviewDraft } from './today/use-review-draft.js'
import { Note } from './ui.js'
import { voiceSummaryOf } from './model/voice/summary.js'
import { VoiceScreen } from './voice/VoiceScreen.js'
import { useVoice } from './voice.js'
import { useLearnedLanguage, voiceWordsOf } from './voice-texts.js'
import { GuessWordsRow } from './GuessWordsRow.js'
import { useAppT } from './use-t.js'

/** 0 = Sunday, as the hub reads `Reminder.days`; shown Monday first. */
const WEEK = [1, 2, 3, 4, 5, 6, 0] as const

/**
 * The Settings entry: the daily reminder. The phone sends its own UTC offset with it (the hub does not know
 * where the person is), and the hub skips the reminder on a day the learner already practised.
 */
export function SettingsPanel(): React.JSX.Element {
  const t = useAppT()
  const { spacing } = useKitTheme()
  const { resolved: locale } = useKitLanguage()
  const { ready, progress, update, downloads, unitRefs } = usePractice()
  const [showDownloads, setShowDownloads] = useState(false)
  const extra = useExtraLesson()
  const review = useReviewDraft()
  const [showVoice, setShowVoice] = useState(false)
  const voice = useVoice()
  const words = voiceWordsOf(t, useLearnedLanguage())
  usePushedScreen(showDownloads, () => setShowDownloads(false))
  if (extra.screen !== null) return extra.screen
  if (showVoice) return <VoiceScreen onBack={() => setShowVoice(false)} />
  if (showDownloads && downloads !== null) {
    // The button offers the first level that still has units off the phone.
    const level = unitRefs.find((u) => missingOf(unitRefs.filter((r) => r.entry.level === u.entry.level), downloads.kept).units.length > 0)?.entry.level ?? unitRefs[0]?.entry.level ?? ''
    return <DownloadsScreen downloads={downloads} units={unitRefs} level={level} onBack={() => setShowDownloads(false)} />
  }
  if (!ready) return <EmptyState icon="bell" title={t('common.loading')} />
  if (progress === null) return <EmptyState icon="bell" title={t('settings.noPairTitle')} body={t('settings.noPairBody')} />
  const reminder = progress.reminder

  const change = (patch: Partial<typeof reminder>): void =>
    update((p, now) => setReminder(p, { ...p.reminder, ...patch, timeZone: deviceTimeZone(), locale }, now))

  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('settings.title')} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        {review === null ? null : <ReviewSettings draft={review} onVoice={() => setShowVoice(true)} />}
        {words.voice === '' ? null : (
          <Section title={t('voice.section')}>
            <Row icon="volume-2" label={t('voice.row.title', words)} description={t(`voice.summary.${voiceSummaryOf(voice.status)}`, words)} onPress={() => setShowVoice(true)} last testID="open-voice" />
          </Section>
        )}
        <Section title={t('settings.reminderSection')}>
          <ToggleRow label={t('settings.reminder')} description={t('settings.reminderHint')} value={reminder.enabled} onValueChange={(enabled) => change({ enabled })} haptic="action" />
          <SelectRow label={t('settings.time')} options={reminderTimes().map((time) => ({ value: time, label: time }))} value={reminder.time} onChange={(time) => change({ time })} />
          <GuessWordsRow />
        </Section>
        <Section title={t('settings.daysSection')}>
          {WEEK.map((day, i) => (
            <ToggleRow
              key={day}
              label={t(`day.${day}`)}
              value={reminder.days.includes(day)}
              disabled={!reminder.enabled}
              onValueChange={(on) => change({ days: on ? [...reminder.days, day].toSorted() : reminder.days.filter((d) => d !== day) })}
              last={i === WEEK.length - 1}
            />
          ))}
        </Section>
        {extra.sections}
        {downloads === null ? null : (
          <Section title={t('dl.title')}>
            <Row
              label={t('dl.row')}
              description={t('dl.rowHint', { size: formatMegabytes(unitRefs.filter((u) => downloads.kept.has(u.hash)).reduce((sum, u) => sum + u.bytes, 0), locale) })}
              icon="download"
              onPress={() => setShowDownloads(true)}
              last
              testID="open-downloads"
            />
          </Section>
        )}
        <Note>{t('settings.note')}</Note>
      </KitScreenScroll>
      {review !== null && review.dirty ? <SaveDiscardBar onSave={review.save} onDiscard={review.discard} message={t('activities.save')} dirty /> : null}
    </View>
  )
}
