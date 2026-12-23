import { Text, View } from 'react-native'
import { EmptyState, Icon, Section, useConfirm } from '@dominevo/viewer-kit'
import type { Language } from '../../shared/content-schema.js'
import { MAX_REVIEW_WORDS } from '../../shared/dictionary/review-words.js'
import type { FalseFriend, PackState, Sense, WordPage } from '../../shared/dictionary/schema.js'
import { profileOf } from '../../shared/languages/index.js'
import { removeDictionaryWord } from '../../shared/progress.js'
import { creditOf, missingViewOf, removeConfirmOf, removeOffered, senseLinesOf, type SenseLine } from '../model/dictionary/view.js'
import { Button, Row } from '../kit.js'
import { addToReview, reviewStateOf, warningOf } from '../model/dictionary/word-state.js'
import { usePractice } from '../practice.js'
import { GenderBox } from '../review/GenderBox.js'
import { StrengthMark } from '../review/StrengthMark.js'
import { largeText, useTheme } from '../theme.js'
import { useAppLanguage, useAppT } from '../use-t.js'
import { ListenButton } from '../voice/ListenButton.js'

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/** The word as its page and its sheet head it: the article of a noun in its gender box, the word, and the play button for a word of the learned language. */
export function WordHead({ page, learned, compact = false }: { readonly page: WordPage; readonly learned: Language; readonly compact?: boolean }): React.JSX.Element {
  const { colors, spacing, typography } = useTheme()
  const large = largeText(typography)
  const gender = page.genders[0]
  const article = gender === undefined ? null : profileOf(page.lang).articleFor(page.head, gender)
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
      {article === null ? null : <GenderBox article={article} gender={gender} language={page.lang} />}
      <Text testID="word-head" style={{ flex: 1, color: colors.foreground, fontSize: compact ? large.xxl : large.xxxl, fontWeight: typography.weight.bold }}>{page.head}</Text>
      {page.lang === learned ? <ListenButton text={article === null ? page.head : `${article} ${page.head}`} place="dictionary.word" testID="word-play" /> : null}
    </View>
  )
}

/** The grammar of the word in one quiet line: its gender (both, when two are right) and its plural. Null when there is nothing to say. */
export function WordFacts({ page }: { readonly page: WordPage }): React.JSX.Element | null {
  const t = useAppT()
  const { colors, typography } = useTheme()
  const plural = page.forms.plural
  const article = profileOf(page.lang).pluralArticle
  const parts = [page.genders.map((gender) => t(`gender.${gender}`)).join(' / '), plural === undefined ? '' : t('word.pluralLine', { form: article === null ? plural : `${article} ${plural}` })].filter((part) => part !== '')
  if (parts.length === 0) return null
  return <Text testID="word-facts" style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{parts.join(' · ')}</Text>
}

/** The warning of a false friend: what the word looks like, what it means, and how the look-alike is really said. A doubtful one says so and shows its note. */
export function FalseFriendNotice({ entry, testID = 'false-friend' }: { readonly entry: FalseFriend; readonly testID?: string }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, radius, typography } = useTheme()
  const warning = warningOf(entry, useAppLanguage())
  return (
    <View testID={testID} accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.lg, padding: spacing.xl, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.warning, backgroundColor: colors.warningFill }}>
      <Icon name="triangle-alert" size={20} color={colors.warningOn} />
      <View style={{ flex: 1, gap: spacing.sm }}>
        <Text style={{ color: colors.warningOn, fontSize: typography.size.lg, fontWeight: typography.weight.bold }}>{t(entry.doubt === true ? 'word.friend.doubtTitle' : 'word.friend.title', { looksLike: warning.looksLike })}</Text>
        <Text style={{ color: colors.warningOn, fontSize: typography.size.lg }}>{t('word.friend.body', { word: warning.word, looksLike: warning.looksLike, means: warning.means, said: warning.said })}</Text>
        {warning.note === null ? null : <Text testID="false-friend-note" style={{ color: colors.warningOn, fontSize: typography.size.lg }}>{warning.note}</Text>}
      </View>
    </View>
  )
}

/** One meaning: what it is about (the source's definition, marked when it is not in the language of the screen, or the language of the translations), then the translations. */
function SenseBlock({ line }: { readonly line: SenseLine }): React.JSX.Element {
  const { colors, spacing, typography } = useTheme()
  const large = largeText(typography)
  return (
    <View style={{ gap: spacing.sm }}>
      <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{line.label}</Text>
      <Text style={{ color: colors.foreground, fontSize: large.xl }}>{line.translations}</Text>
    </View>
  )
}

export interface MeaningsProps {
  readonly senses: readonly Sense[]
  /** The language of the word, which the source's definitions are in. */
  readonly of: Language
  /** The language of the translations. */
  readonly language: Language
  readonly testID?: string
}

/** The meanings of the word, in the other language of the pair, in one card (`senseLinesOf`). */
export function Meanings({ senses, of, language, testID }: MeaningsProps): React.JSX.Element | null {
  const t = useAppT()
  const uiLang = useAppLanguage()
  const { colors, spacing, radius } = useTheme()
  const lines = senseLinesOf(senses, { glossLang: of, uiLang, fallback: capital(t(`lang.${language}`)) }, t)
  if (lines.length === 0) return null
  return (
    <View testID={testID} style={{ gap: spacing.xl, padding: spacing.xl, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
      {lines.map((line, i) => (
        <SenseBlock key={`${i}:${line.translations}`} line={line} />
      ))}
    </View>
  )
}

/**
 * The review of the word. "Add to review" only where the hub gives a card for it; a word in review says so,
 * with how well it is known. "Remove from review" only where `canRemove` (the full page) and only for a
 * dictionary word: one of ours is in review because a lesson taught it.
 */
export function ReviewControl({ page, canRemove }: { readonly page: WordPage; readonly canRemove: boolean }): React.JSX.Element | null {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  const { progress, update } = usePractice()
  const confirm = useConfirm()
  if (progress === null) return null
  const state = reviewStateOf(page, progress)
  if (state.kind === 'none') return null
  if (state.kind === 'add') {
    const full = !addToReview(progress, page, new Date()).ok
    return (
      <View style={{ gap: spacing.md }}>
        <Button label={t('word.add')} size="lg" disabled={full} onPress={() => update((p, now) => { const added = addToReview(p, page, now); return added.ok ? added.progress : p })} testID="word-add" />
        {full ? <Text testID="word-full" style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t('word.full', { n: MAX_REVIEW_WORDS })}</Text> : null}
      </View>
    )
  }
  const remove = (): void => {
    void confirm(removeConfirmOf(t, page.head)).then((yes) => {
      if (yes) update((p, now) => removeDictionaryWord(p, page.id, now))
    })
  }
  return (
    <View style={{ gap: spacing.md }}>
      <View testID="word-in-review">
        <Section>
          <Row label={t('word.inReview')} description={t('word.inReviewBody')} leading={<Icon name="check" size={20} color={colors.success} />} right={<StrengthMark strength={state.strength} />} last />
        </Section>
      </View>
      {removeOffered(state, canRemove) ? <Button label={t('word.remove')} kind="secondary" onPress={remove} testID="word-remove" /> : null}
    </View>
  )
}

/**
 * The way to the sources page, and above it the credit of the source whose data is on screen (the licence
 * asks for it; `creditOf`, in the language of the screen). The way is always there, also when everything
 * shown is ours and when no dictionary is installed: only the credit depends on what is shown.
 */
export function CreditLine({ source, onSources }: { readonly source: string | null; readonly onSources: () => void }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  const credit = creditOf(source, t)
  return (
    <View style={{ gap: spacing.md }}>
      {credit === null ? null : <Text testID="dictionary-credit" style={{ paddingHorizontal: spacing.md, color: colors.foregroundMuted, fontSize: typography.size.md }}>{credit}</Text>}
      <Section>
        <Row label={t('word.credit.link')} leading={<Icon name="scale" size={20} color={colors.foregroundMuted} />} onPress={onSources} last testID="dictionary-sources" />
      </Section>
    </View>
  )
}

/** A word neither the hub nor the phone can show, on its page and in its sheet: why, and a way to ask again when the hub did not answer (`missingViewOf`). */
export function MissingWord({ why, onRetry }: { readonly why: 'offline' | 'failed' | PackState; readonly onRetry: () => void }): React.JSX.Element {
  const t = useAppT()
  const view = missingViewOf(why)
  return <EmptyState icon={view.icon} title={t('word.missing.title')} body={t(view.body)} {...(view.retry ? { action: { label: t('common.retry'), onPress: onRetry } } : {})} />
}
