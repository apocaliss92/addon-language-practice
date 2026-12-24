import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { Icon, KitScreenScroll } from '@dominevo/viewer-kit'
import { Button, SaveDiscardBar } from '../kit.js'
import { RATING, type Rating } from '../../shared/fsrs.js'
import { articleOf, profileOf } from '../../shared/languages/index.js'
import { labelTerm, type CardView } from '../model/level-flow.js'
import { governsOf } from '../model/governs.js'
import type { CardIntervals, Interval } from '../model/today/intervals.js'
import type { GroupId } from '../model/today/plan.js'
import type { SaveNotice } from '../model/save-notice.js'
import { SaveNoticeLine } from '../path/SaveNoticeLine.js'
import { useCardFriends } from '../dictionary/use-dictionary.js'
import { cardMeaningOf, friendOnCard } from '../model/dictionary/view.js'
import { CreditLine, FalseFriendNotice } from '../dictionary/WordParts.js'
import { isDictionaryId } from '../../shared/dictionary/ids.js'
import { GenderBox } from '../review/GenderBox.js'
import { CardHelp } from './CardHelp.js'
import { GROUP_ICONS } from './PlanList.js'
import { useCardHelp } from './use-card-help.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { itemSpeechOf } from '../model/voice/listen-text.js'
import { ListenLine } from '../voice/ListenButton.js'

const RATINGS = [
  ['again', RATING.again],
  ['hard', RATING.hard],
  ['good', RATING.good],
  ['easy', RATING.easy],
] as const

/** The source of every word that reaches the review from the dictionary. */
const DICTIONARY_WORD_SOURCE = 'wikdict'

/** One card: the meaning first, the answer on the back, then the four ratings, each with the real time until the card comes back. */
export interface CardStepProps {
  readonly card: CardView
  /** Why the card is in the daily plan: shown as a badge on the back. Free training has none. */
  readonly group: GroupId | 'free'
  /** What each rating does to the card (the scheduler's), or null when it is not known. */
  readonly intervals: CardIntervals | null
  /** Set while the last rating is not safely stored yet. */
  readonly saving: SaveNotice | null
  readonly onRate: (rating: Rating) => void
  /** Opens the Sources page: asked from the credit under a card whose meaning is the dictionary's. */
  readonly onSources: () => void
  /** Free training: a way out that is not Back, under the main button. */
  readonly onStop?: () => void
}

export function CardStep({ card, group, intervals, saving, onRate, onSources, onStop }: CardStepProps): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography, radius } = useTheme()
  const [shown, setShown] = useState(false)
  const say = (interval: Interval): string => t(`interval.${interval.unit}.${interval.n === 1 ? 'one' : 'other'}`, { n: interval.n })
  const { item, language } = card
  const example = item.examples[0]
  const noun = item.kind === 'word' && item.pos === 'noun' ? item : null
  const article = noun === null ? null : articleOf(profileOf(language), noun)
  const gender = noun?.gender === undefined || noun.pluralOnly === true ? undefined : noun.gender
  const plural = typeof noun?.plural === 'string' ? `${profileOf(language).pluralArticle ?? ''} ${noun.plural}`.trim() : null
  const word = labelTerm(item, language)
  // The false friend of the word is on the back only: on the front it would give the answer away.
  const friend = friendOnCard(useCardFriends(), item.term, shown)
  const help = useCardHelp(item, shown)
  const governs = governsOf(item)
  const governsLine = governs === null ? null : t(governs.preposition === null ? 'card.governsCase' : 'card.governs', { preposition: governs.preposition ?? '', case: t(`case.${governs.case}`) })
  return (
    <View style={{ flex: 1 }}>
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl, flexGrow: 1 }}>
        <View testID={shown ? 'card-back' : 'card-front'} style={{ flexGrow: 1, minHeight: 360, justifyContent: 'center', gap: spacing.lg, padding: spacing['2xl'], borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
          {shown && group !== 'free' ? (
            <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.pill, backgroundColor: colors.surfaceHover }}>
              <Icon name={GROUP_ICONS[group]} size={16} color={colors.foregroundMuted} />
              <Text testID="card-group" style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t(`today.group.${group}`)}</Text>
            </View>
          ) : null}
          <Text testID="card-meaning" style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{cardMeaningOf(item, t)}</Text>
          {shown ? (
            <View style={{ gap: spacing.lg }}>
              {article === null ? null : (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
                  <GenderBox article={article} gender={gender} language={language} />
                  {gender === undefined ? null : <Text testID="card-gender" style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t(`gender.${gender}`)}</Text>}
                </View>
              )}
              <ListenLine text={itemSpeechOf(item, language)} place="card.word" testID="card-play-word">
                <Text style={{ color: colors.foreground, fontSize: typography.size.xxxl, fontWeight: typography.weight.bold }}>{word}</Text>
              </ListenLine>
              {plural === null ? null : (
                <ListenLine text={plural} place="card.plural" testID="card-play-plural">
                  <Text testID="card-plural" style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t('card.plural', { form: plural })}</Text>
                </ListenLine>
              )}
              {governsLine === null ? null : <Text testID="card-governs" style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{governsLine}</Text>}
              {example === undefined ? null : (
                <View style={{ gap: spacing.sm, paddingTop: spacing.lg }}>
                  <ListenLine text={example.text} place="card.example" testID="card-play-example">
                    <Text style={{ color: colors.foreground, fontSize: typography.size.xl }}>{example.text}</Text>
                  </ListenLine>
                  <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{example.translation}</Text>
                </View>
              )}
              {friend === null ? null : <FalseFriendNotice entry={friend} testID="card-false-friend" />}
              <CardHelp help={help} />
            </View>
          ) : (
            <View style={{ gap: spacing.lg }}>
              <Text style={{ color: colors.foreground, fontSize: typography.size.xxl, fontWeight: typography.weight.bold }}>{t('card.front', { language: t(`lang.${language}`) })}</Text>
              <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t(article === null ? 'card.hintPlain' : 'card.hint')}</Text>
            </View>
          )}
        </View>
        {/* The meaning of a word added from the dictionary is the source's text: its credit is due where it is read. A lesson's card is ours. */}
        {shown && isDictionaryId(item.id) ? <CreditLine source={DICTIONARY_WORD_SOURCE} onSources={onSources} /> : null}
      </KitScreenScroll>
      {/* A note being written is saved or left first: rating the card would lose it. */}
      {help.dirty ? <SaveDiscardBar onSave={help.save} onDiscard={help.discard} message={t('card.noteSave')} dirty /> : (
        <View style={{ padding: spacing.xl, gap: spacing.lg, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.backgroundElevated }}>
          <SaveNoticeLine notice={saving} />
          {shown ? (
            <>
              <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t('session.remember')}</Text>
              <View style={{ flexDirection: 'row', gap: spacing.md }}>
                {RATINGS.map(([name, rating]) => (
                  <Pressable key={name} accessibilityRole="button" accessibilityLabel={`${t(`session.rate.${name}`)}${intervals === null ? '' : `, ${say(intervals[name])}`}`} onPress={() => onRate(rating)} testID={`rate-${name}`} style={{ flex: 1, alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.lg, paddingHorizontal: spacing.sm, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
                    <Text style={{ color: colors.foreground, fontSize: typography.size.lg, fontWeight: typography.weight.medium, textAlign: 'center' }}>{t(`session.rate.${name}`)}</Text>
                    {intervals === null ? null : <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md, textAlign: 'center' }}>{say(intervals[name])}</Text>}
                  </Pressable>
                ))}
              </View>
            </>
          ) : (
            <>
              <Button label={t('card.turn')} onPress={() => setShown(true)} size="lg" testID="card-show" />
              {onStop === undefined ? null : <Button label={t('train.stop')} kind="secondary" onPress={onStop} testID="train-stop" />}
            </>
          )}
        </View>
      )}
    </View>
  )
}
