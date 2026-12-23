import { Linking, Pressable, Text, View } from 'react-native'
import { EmptyState, Icon, KitScreenScroll, ScreenToolbar, useNotice } from '@dominevo/viewer-kit'
import { DICTIONARY_SOURCES, type DictionarySource } from '../../shared/dictionary/sources.js'
import { Button, Row } from '../kit.js'
import { installedCardOf } from '../model/dictionary/pack-card.js'
import { sourceLinksOf, sourceTextOf, type SourceLink } from '../model/dictionary/view.js'
import { Notice } from '../path/Notice.js'
import { ListGroup } from '../review/ListGroup.js'
import { usePushedScreen } from '../pushed-screen.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { PackCard } from './PackCard.js'
import { useSources } from './use-dictionary.js'
import type { PackDownload } from './use-pack-download.js'

function Fact({ title, text }: { readonly title: string; readonly text: string }): React.JSX.Element {
  const { colors, spacing, typography } = useTheme()
  return (
    <View style={{ gap: spacing.sm }}>
      <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{title}</Text>
      <Text selectable style={{ color: colors.foreground, fontSize: typography.size.lg }}>{text}</Text>
    </View>
  )
}

/** A page of a source: a link (the kit's row is a button), named, with its address written out; it opens in the browser. */
function LinkRow({ link, last, onOpen }: { readonly link: SourceLink; readonly last: boolean; readonly onOpen: (url: string) => void }): React.JSX.Element {
  const { colors, spacing, typography } = useTheme()
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={link.label} onPress={() => onOpen(link.url)} testID={`source-link-${link.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, padding: spacing.xl, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.border }}>
      <View style={{ flex: 1, gap: spacing.sm }}>
        <Text style={{ color: colors.foreground, fontSize: typography.size.lg }}>{link.label}</Text>
        <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{link.url}</Text>
      </View>
      <Icon name="external-link" size={18} color={colors.foregroundMuted} />
    </Pressable>
  )
}

/**
 * A source: its credit, where its data comes from, its licence and what was changed, in the language of the
 * screen (`sourceTextOf`; the licence keeps its own name), then its pages as links that open them in the
 * browser, each with its address written out.
 */
function SourceCard({ source }: { readonly source: DictionarySource }): React.JSX.Element {
  const t = useAppT()
  const notice = useNotice()
  const { colors, spacing, radius, typography } = useTheme()
  const text = sourceTextOf(source, t)
  const links = sourceLinksOf(source, t)
  const open = (url: string): void => {
    Linking.openURL(url).catch(() => notice({ title: t('sources.linkFailed'), message: url }))
  }
  return (
    <View style={{ gap: spacing.md }}>
      <View testID={`source-${source.id}`} style={{ gap: spacing.xl, padding: spacing.xl, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
        <Text style={{ color: colors.foreground, fontSize: typography.size.lg, fontWeight: typography.weight.bold }}>{source.name}</Text>
        <Text selectable style={{ color: colors.foreground, fontSize: typography.size.lg }}>{text.credit}</Text>
        <Fact title={t('sources.origin')} text={text.origin} />
        <Fact title={t('sources.licence')} text={text.licence} />
        <Fact title={t('sources.changes')} text={text.changes} />
      </View>
      <View testID={`source-links-${source.id}`} style={{ borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
        {links.map((link, i) => (
          <LinkRow key={link.id} link={link} last={i === links.length - 1} onOpen={open} />
        ))}
      </View>
    </View>
  )
}

/**
 * Where the dictionary's data comes from and under which licence: the sources and the dictionaries installed
 * on this hub (`dictionary/sources`). When the hub does not answer, the sources the app itself knows are
 * shown, and it is said that the list of installed dictionaries is missing. Opened from the Dictionary, it
 * also carries the card of the installed dictionary of the pair, where it can be removed; the list is read
 * again when it is.
 */
export interface SourcesScreenProps {
  readonly onBack: () => void
  /** The full dictionary of the pair being studied, when the page is opened from a place that knows it. */
  readonly download?: PackDownload
}

export function SourcesScreen({ onBack, download }: SourcesScreenProps): React.JSX.Element {
  const t = useAppT()
  const { spacing } = useTheme()
  const { load, retry } = useSources(download?.changes ?? 0)
  const card = download === undefined ? null : installedCardOf(download.status)
  usePushedScreen(true, onBack)
  const sources = load.kind === 'ready' ? load.reply.sources : DICTIONARY_SOURCES
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('sources.title')} onBack={onBack} />
      {load.kind === 'loading' ? (
        <EmptyState icon="scale" title={t('sources.loadingTitle')} />
      ) : (
        <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
          <Notice icon="info" text={t('sources.own')} />
          {load.kind === 'failed' ? (
            <View testID="sources-phone" style={{ gap: spacing.md }}>
              <Notice icon="wifi-off" text={t('sources.phone')} />
              <Button label={t('common.retry')} kind="secondary" onPress={retry} testID="sources-retry" />
            </View>
          ) : null}
          {sources.map((source) => (
            <SourceCard key={source.id} source={source} />
          ))}
          {load.kind !== 'ready' ? null : load.reply.packs.length === 0 ? (
            <Notice icon="info" text={t('sources.noPacks')} testID="sources-no-packs" />
          ) : (
            <ListGroup title={t('sources.packs')} testID="sources-packs">
              {load.reply.packs.map((pack, i) => (
                <Row key={`${pack.head}-${pack.target}`} label={t('sources.pack', { head: t(`lang.${pack.head}`), target: t(`lang.${pack.target}`) })} description={t(`sources.packValue.${pack.entries === 1 ? 'one' : 'other'}`, { n: pack.entries, date: pack.sourceDate })} value={sources.find((s) => s.id === pack.source)?.name ?? pack.source} last={i === load.reply.packs.length - 1} />
              ))}
            </ListGroup>
          )}
          {download === undefined || card === null ? null : <PackCard card={card} download={download} />}
        </KitScreenScroll>
      )}
    </View>
  )
}
