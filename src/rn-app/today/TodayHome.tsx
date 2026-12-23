import { View } from 'react-native'
import { KitScreenScroll, ScreenToolbar, Section } from '@dominevo/viewer-kit'
import { Button, Row, useKitNetwork } from '../kit.js'
import type { Idiom } from '../../shared/content-schema.js'
import { ACTIVITIES } from '../../shared/progress.js'
import { usableActivities } from '../model/today/activities.js'
import { DEVICE_CAPABILITIES } from '../capabilities.js'
import { Notice } from '../path/Notice.js'
import { plural } from '../plural.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { HeroCard } from './HeroCard.js'
import { IdiomCard } from './IdiomOfDay.js'
import { LengthPicker } from './LengthPicker.js'
import { PlanList } from './PlanList.js'
import type { TodayData } from './use-today.js'

export interface TodayHomeProps {
  readonly today: TodayData
  readonly idiom: Idiom | null
  readonly onStart: () => void
  readonly onActivities: () => void
  readonly onIdiom: () => void
  readonly onLesson: () => void
}

/** What the hero says under its title: how many exercises and about how long, or how it went when the day is done. */
function bodyOf(today: TodayData, t: ReturnType<typeof useAppT>): string {
  const n = today.plan.total
  if (today.summary.finished) {
    const exercises = plural(t, 'today.heroShort', n)
    return today.summary.minutes > 0 ? t('today.doneBody', { exercises, time: plural(t, 'today.minutes', today.summary.minutes) }) : t('today.doneBodyNoTime', { exercises })
  }
  return t(`today.heroBody.${n === 1 ? 'one' : 'other'}`, { n, minutes: today.length.minutes })
}

/** Oggi: the review of the day, its length (for today only), its activities, what is in it, the idiom of the day and the lesson to go on with. */
export function TodayHome({ today, idiom, onStart, onActivities, onIdiom, onLesson }: TodayHomeProps): React.JSX.Element {
  const t = useAppT()
  const { spacing } = useTheme()
  const offline = useKitNetwork()?.kind === 'offline'
  const { finished } = today.summary
  const started = today.plan.done > 0
  const on = usableActivities(today.progress.activities, DEVICE_CAPABILITIES).length
  const lesson = today.lesson
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('app.sections.today')} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        {offline ? <Notice icon="wifi-off" text={t('today.offline')} testID="today-offline" /> : null}
        <HeroCard total={today.plan.total} done={today.plan.done} finished={finished} body={bodyOf(today, t)} streak={today.streak} week={today.week} />
        {finished ? null : (
          <Section title={t('today.length')}>
            <View style={{ padding: spacing.lg, gap: spacing.md }}>
              <LengthPicker value={today.length.minutes} onChange={(minutes) => today.phone.setLength(today.day, minutes)} />
              {today.length.onlyToday ? <Row label={t('today.lengthOnlyToday', { minutes: today.progress.reviewMinutes })} last /> : null}
            </View>
          </Section>
        )}
        <Section>
          <Row icon="sliders-horizontal" label={t('today.activities')} value={t('today.activitiesCount', { on, total: ACTIVITIES.length })} onPress={onActivities} last testID="today-activities" />
        </Section>
        {finished ? null : <Button label={t(started ? 'today.resume' : 'today.start')} onPress={onStart} size="lg" testID="today-start" />}
        <PlanList stats={today.stats} started={started} finished={finished} />
        {idiom === null ? null : <IdiomCard idiom={idiom} onPress={onIdiom} />}
        {lesson === null ? null : (
          <Section>
            <Row
              icon="book-open"
              label={t(lesson.lesson.done > 0 ? 'today.continueLesson' : 'today.startLesson')}
              description={t('today.lessonCount', { title: lesson.lesson.lesson.title, done: lesson.lesson.done, total: lesson.lesson.total })}
              onPress={onLesson}
              last
              testID="today-lesson"
            />
          </Section>
        )}
      </KitScreenScroll>
    </View>
  )
}
