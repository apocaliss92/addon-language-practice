import { ScrollView, View } from 'react-native'
import { EmptyState, SheetHeader, SheetModal } from '@dominevo/viewer-kit'
import { Button } from '../kit.js'
import { Notice } from '../path/Notice.js'
import { Pills } from '../path/Pills.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { useDictionaryPair, useFalseFriends, useOnline, usePhoneWords, useWordPage, type DictionaryPair } from './use-dictionary.js'
import { friendOfPage } from './WordPage.js'
import { CreditLine, FalseFriendNotice, Meanings, MissingWord, ReviewControl, WordFacts, WordHead } from './WordParts.js'

function SheetBody({ id, course, onOpen, onSources }: { readonly id: string; readonly course: DictionaryPair; readonly onOpen: () => void; readonly onSources: () => void }): React.JSX.Element {
  const t = useAppT()
  const { spacing } = useTheme()
  const online = useOnline()
  const words = usePhoneWords(course.learned)
  const friends = useFalseFriends()
  const { load, retry } = useWordPage(id, words, online)
  if (load.kind === 'loading') return <EmptyState icon="book-a" title={t('word.loadingTitle')} />
  if (load.kind === 'missing') return <MissingWord why={load.why} onRetry={retry} />
  const page = load.page
  const friend = friendOfPage(page, course.learned, friends.entries)
  const pills = [page.level ?? '', page.pos === null ? '' : t(`pos.${page.pos}`)].filter((label) => label !== '')
  return (
    <View style={{ gap: spacing.xl }}>
      {load.from === 'hub' ? null : (
        <View style={{ gap: spacing.md }}>
          <Notice icon="wifi-off" text={t(`word.phone.${load.from}`)} testID="sheet-phone" />
          {load.from === 'failed' ? <Button label={t('common.retry')} kind="secondary" onPress={retry} testID="sheet-retry" /> : null}
        </View>
      )}
      <View style={{ gap: spacing.md }}>
        <WordHead page={page} learned={course.learned} compact />
        <WordFacts page={page} />
        <Pills labels={pills} />
      </View>
      {friend === null ? null : <FalseFriendNotice entry={friend} testID="sheet-false-friend" />}
      <Meanings senses={page.senses.slice(0, 2)} of={page.lang} language={page.lang === course.learned ? course.known : course.learned} testID="sheet-meanings" />
      <ReviewControl page={page} canRemove={false} />
      <Button label={t('sheet.open')} kind="secondary" onPress={onOpen} testID="sheet-open" />
      {/* The credit of the source is due where its text is read: a word that is all ours has none, and no row for it. */}
      {page.credit === null ? null : <CreditLine source={page.credit} onSources={onSources} />}
    </View>
  )
}

export interface WordSheetProps {
  /** The word to show, or null: the sheet is closed. */
  readonly id: string | null
  readonly onClose: () => void
  /** Leaves the sheet for the full page of the word. */
  readonly onOpen: (id: string) => void
  /** Leaves the sheet for the Sources page, from the credit of a word the dictionary gave. */
  readonly onSources: () => void
}

/**
 * A word at a glance, over the list it was pressed in: what it means, its gender, its false friend, and its
 * review. It opens from single words only (a row of a word list), never from a word inside a sentence, and
 * it cannot take a word out of review: that is the full page's.
 */
export function WordSheet({ id, onClose, onOpen, onSources }: WordSheetProps): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, radius } = useTheme()
  const course = useDictionaryPair()
  return (
    <SheetModal visible={id !== null} onClose={onClose} scrimColor={colors.scrim} backdropLabel={t('sheet.close')} testID="word-sheet" sheetStyle={{ backgroundColor: colors.backgroundElevated, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: '92%' }}>
      <View style={{ flexShrink: 1, padding: spacing.xl, gap: spacing.md }}>
        <SheetHeader title={t('word.title')} onClose={onClose} closeLabel={t('sheet.close')} />
        <ScrollView style={{ flexGrow: 0 }}>{id === null || course === null ? null : <SheetBody id={id} course={course} onOpen={() => onOpen(id)} onSources={onSources} />}</ScrollView>
      </View>
    </SheetModal>
  )
}
