import { useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { EmptyState, KitScreenScroll, ScreenToolbar } from '@dominevo/viewer-kit'
import type { FalseFriend, WordPage as WordPageData } from '../../shared/dictionary/schema.js'
import { Button, Row } from '../kit.js'
import { searchInsteadOf } from '../model/dictionary/view.js'
import { falseFriendOf, formLinesOf } from '../model/dictionary/word-state.js'
import { Notice } from '../path/Notice.js'
import { Pills } from '../path/Pills.js'
import { usePushedScreen } from '../pushed-screen.js'
import { ListGroup } from '../review/ListGroup.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { ListenButton } from '../voice/ListenButton.js'
import { SourcesScreen } from './SourcesScreen.js'
import { useDictionaryPair, useFalseFriends, useOnline, usePhoneWords, useWordPage, type DictionaryPair } from './use-dictionary.js'
import { CreditLine, FalseFriendNotice, Meanings, MissingWord, ReviewControl, WordFacts, WordHead } from './WordParts.js'

/** The false friend of a page: the hub's, or for a page drawn from the phone the one of the kept list. Only a word of the learned language has one. */
export function friendOfPage(page: WordPageData, learned: string, entries: readonly FalseFriend[]): FalseFriend | null {
  if (page.falseFriend !== null) return page.falseFriend
  return page.lang === learned ? falseFriendOf(entries, page.head) : null
}

interface BodyProps {
  readonly page: WordPageData
  readonly from: 'hub' | 'offline' | 'failed' | 'pack'
  readonly course: DictionaryPair
  readonly onSources: () => void
  readonly onIdiom?: (id: string) => void
  /** Asks the hub again: given when the page is the phone's because the hub did not answer. */
  readonly onRetry?: () => void
}

function WordBody({ page, from, course, onSources, onIdiom, onRetry }: BodyProps): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  const friends = useFalseFriends()
  const friend = friendOfPage(page, course.learned, friends.entries)
  const other = page.lang === course.learned ? course.known : course.learned
  const forms = formLinesOf(page.forms)
  const pills = [page.level ?? '', page.pos === null ? '' : t(`pos.${page.pos}`), friend === null ? '' : t('word.friend.pill')].filter((label) => label !== '')
  const spoken = page.lang === course.learned
  return (
    <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
      {from === 'hub' ? null : (
        <View style={{ gap: spacing.md }}>
          <Notice icon="wifi-off" text={t(`word.phone.${from}`)} testID="word-phone" />
          {onRetry === undefined ? null : <Button label={t('common.retry')} kind="secondary" onPress={onRetry} testID="word-retry" />}
        </View>
      )}
      <View style={{ gap: spacing.md }}>
        <WordHead page={page} learned={course.learned} />
        <WordFacts page={page} />
        <Pills labels={pills} />
      </View>
      {friend === null ? null : <FalseFriendNotice entry={friend} />}
      <Meanings senses={page.senses} of={page.lang} language={other} testID="word-meanings" />
      <ReviewControl page={page} canRemove />
      {forms.length === 0 ? null : (
        <ListGroup title={t('word.forms')} testID="word-forms">
          {forms.map((line, i) => (
            <Row key={line.key} label={t(`word.form.${line.key}`)} value={line.value} last={i === forms.length - 1} />
          ))}
        </ListGroup>
      )}
      {page.examples.length === 0 ? null : (
        <ListGroup title={t('word.examples')} testID="word-examples">
          {page.examples.map((example, i) => (
            <Row key={example.text} label={example.text} description={example.translation} right={spoken ? <ListenButton text={example.text} place="dictionary.example" testID={`word-example-play-${i}`} /> : undefined} last={i === page.examples.length - 1} />
          ))}
        </ListGroup>
      )}
      {page.idioms.length === 0 ? null : (
        <ListGroup title={t('word.idioms')} testID="word-idioms">
          {page.idioms.map((idiom, i) => (
            <Row key={idiom.id} label={idiom.term} description={idiom.meaning} value={idiom.level} {...(onIdiom === undefined ? {} : { onPress: () => onIdiom(idiom.id) })} last={i === page.idioms.length - 1} testID={`word-idiom-${idiom.id}`} />
          ))}
        </ListGroup>
      )}
      {page.more.length === 0 ? null : (
        <View style={{ gap: spacing.md }}>
          <Text style={{ paddingHorizontal: spacing.md, color: colors.foregroundMuted, fontSize: typography.size.lg, fontWeight: typography.weight.medium }}>{t('word.more')}</Text>
          <Meanings senses={page.more} of={page.lang} language={other} testID="word-more" />
        </View>
      )}
      <CreditLine source={page.credit} onSources={onSources} />
    </KitScreenScroll>
  )
}

export interface WordPageProps {
  /** One of our item ids (`hund`) or a dictionary id (`wd.de.hund.x1`). */
  readonly id: string
  readonly onBack: () => void
  /** Opens one of our idioms that hold the word; without it the idioms are listed and not pressable. */
  readonly onIdiom?: (id: string) => void
  /** The word of the row that opened the page from an id kept on the phone, and where to go when the hub has no page for that id any more (`searchInsteadOf`). */
  readonly kept?: { readonly word: string; readonly onGone: (word: string) => void }
}

/**
 * The full page of a word: the hub's when it answers, else what the phone holds of it, said plainly. The
 * only place a dictionary word can be taken out of review. A page opened from a kept id that the hub no
 * longer has hands its word back to be searched.
 */
export function WordPage({ id, onBack, onIdiom, kept }: WordPageProps): React.JSX.Element {
  const t = useAppT()
  const course = useDictionaryPair()
  const online = useOnline()
  const words = usePhoneWords(course?.learned ?? 'de')
  const { load, retry } = useWordPage(id, words, online)
  const [sources, setSources] = useState(false)
  usePushedScreen(!sources, onBack)
  const instead = load.kind === 'missing' ? searchInsteadOf(load.why, kept?.word ?? null) : null
  const gone = useRef(kept?.onGone)
  gone.current = kept?.onGone
  useEffect(() => {
    if (instead !== null) gone.current?.(instead)
  }, [instead])
  if (sources) return <SourcesScreen onBack={() => setSources(false)} />
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('word.title')} onBack={onBack} />
      {course === null || load.kind === 'loading' ? (
        <EmptyState icon="book-a" title={t('word.loadingTitle')} />
      ) : load.kind === 'missing' ? (
        <MissingWord why={load.why} onRetry={retry} />
      ) : (
        <WordBody page={load.page} from={load.from} course={course} onSources={() => setSources(true)} {...(onIdiom === undefined ? {} : { onIdiom })} {...(load.from === 'failed' ? { onRetry: retry } : {})} />
      )}
    </View>
  )
}
