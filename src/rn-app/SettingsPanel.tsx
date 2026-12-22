import { View } from 'react-native'
import { EmptyState, KitScreenScroll, ScreenToolbar, SelectRow, Section, ToggleRow, useKitLanguage, useKitTheme } from '@dominevo/viewer-kit'
import { setReminder } from '../shared/progress.js'
import { reminderTimes } from './model/stored.js'
import { deviceTimeZone } from '../shared/time-zone.js'
import { usePractice } from './practice.js'
import { Note } from './ui.js'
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
  const { ready, progress, update } = usePractice()
  if (!ready) return <EmptyState icon="bell" title={t('common.loading')} />
  if (progress === null) return <EmptyState icon="bell" title={t('settings.noPairTitle')} body={t('settings.noPairBody')} />
  const reminder = progress.reminder

  const change = (patch: Partial<typeof reminder>): void =>
    update((p, now) => setReminder(p, { ...p.reminder, ...patch, timeZone: deviceTimeZone(), locale }, now))

  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('settings.title')} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        <Section title={t('settings.reminderSection')}>
          <ToggleRow label={t('settings.reminder')} description={t('settings.reminderHint')} value={reminder.enabled} onValueChange={(enabled) => change({ enabled })} haptic="action" />
          <SelectRow label={t('settings.time')} options={reminderTimes().map((time) => ({ value: time, label: time }))} value={reminder.time} onChange={(time) => change({ time })} last />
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
        <Note>{t('settings.note')}</Note>
      </KitScreenScroll>
    </View>
  )
}
