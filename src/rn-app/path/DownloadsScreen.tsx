import { Pressable, Text, View } from 'react-native'
import { EmptyState, Icon, KitScreenScroll, ScreenToolbar, Section, useKitLanguage } from '@dominevo/viewer-kit'
import { Button, Row } from '../kit.js'
import { formatMegabytes, missingOf, type UnitRef } from '../model/downloads.js'
import { plural } from '../plural.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import type { Downloads } from '../use-downloads.js'
import { Notice } from './Notice.js'

export interface DownloadsScreenProps {
  readonly downloads: Downloads
  /** Every unit of the active pair. */
  readonly units: readonly UnitRef[]
  /** The level the "download all" button is for: the one the learner is on. */
  readonly level: string
  readonly onBack: () => void
}

function RowAction({ icon, label, onPress }: { readonly icon: string; readonly label: string; readonly onPress: () => void }): React.JSX.Element {
  const { colors, spacing, typography } = useTheme()
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={spacing.md}>
      <Icon name={icon} size={typography.size.xl} color={colors.foregroundMuted} />
    </Pressable>
  )
}

/** Units kept on the phone: how much room they take, what is on its way (Wi-Fi only), what to remove. */
export function DownloadsScreen({ downloads, units, level, onBack }: DownloadsScreenProps): React.JSX.Element {
  const t = useAppT()
  const { resolved: locale } = useKitLanguage()
  const { colors, spacing, radius, typography } = useTheme()
  const size = (bytes: number): string => formatMegabytes(bytes, locale)
  const onPhone = units.filter((u) => downloads.kept.has(u.hash))
  const running = [...(downloads.active === null ? [] : [downloads.active]), ...downloads.queue.filter((u) => u.hash !== downloads.active?.hash)]
  const mine = units.filter((u) => u.entry.level === level)
  const rest = missingOf(mine, downloads.kept)
  const wholeLevels = [...new Set(units.map((u) => u.entry.level))].filter((l) => {
    const of = units.filter((u) => u.entry.level === l)
    return of.length > 0 && of.every((u) => downloads.kept.has(u.hash))
  })
  const single = onPhone.filter((u) => !wholeLevels.includes(u.entry.level))
  const bytesOf = (list: readonly UnitRef[]): number => list.reduce((sum, u) => sum + u.bytes, 0)
  const waiting = downloads.link !== 'wifi' && downloads.link !== 'ethernet'
  const failure = downloads.failure

  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('dl.title')} onBack={onBack} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        <View style={{ padding: spacing.xl, gap: spacing.xs, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
          <Text style={{ color: colors.foreground, fontSize: typography.size.xxl, fontWeight: typography.weight.bold }}>{t('dl.summary', { size: size(bytesOf(onPhone)) })}</Text>
          <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t('dl.summaryUnits', { n: onPhone.length, total: units.length })}</Text>
        </View>
        {rest.units.length > 0 ? (
          <Button label={t('dl.all', { level, size: size(rest.bytes) })} onPress={() => downloads.download(rest.units.flatMap((m) => units.filter((u) => u.hash === m.hash)))} />
        ) : null}
        {downloads.link === 'offline' ? <Notice icon="cloud-off" text={t('dl.offline')} /> : null}
        {failure === null ? null : <Notice icon="x" text={t(`dl.fail.${failure}`)} />}
        {running.length === 0 ? null : (
          <View style={{ gap: spacing.md }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.md }}>
              <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg, fontWeight: typography.weight.medium }}>{t('dl.running')}</Text>
              <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg, fontWeight: typography.weight.medium }}>{t('dl.wifiOnly')}</Text>
            </View>
            <Section>
              {running.map((u, i) => (
                <Row
                  key={u.hash}
                  label={u.title}
                  description={t(downloads.active?.hash === u.hash ? 'dl.working' : waiting ? 'dl.waiting' : 'dl.queued', { level: u.entry.level, size: size(u.bytes) })}
                  right={<RowAction icon="x" label={t('dl.cancel')} onPress={() => downloads.cancel(u)} />}
                  last={i === running.length - 1}
                  testID={`running-${u.id}`}
                />
              ))}
            </Section>
          </View>
        )}
        {onPhone.length === 0 && running.length === 0 ? (
          <EmptyState icon="smartphone" title={t('dl.onPhone')} body={t('dl.empty')} />
        ) : (
          <View style={{ gap: spacing.md }}>
            <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg, fontWeight: typography.weight.medium, paddingHorizontal: spacing.md }}>{t('dl.onPhone')}</Text>
            <Section>
              {wholeLevels.map((l, i) => {
                const of = units.filter((u) => u.entry.level === l)
                return (
                  <Row
                    key={l}
                    label={t('dl.wholeLevel', { level: l })}
                    description={t('dl.levelMeta', { units: plural(t, 'path.unitCount', of.length), size: size(bytesOf(of)) })}
                    right={<RowAction icon="trash-2" label={t('dl.remove')} onPress={() => of.forEach((u) => downloads.remove(u))} />}
                    last={i === wholeLevels.length - 1 && single.length === 0}
                    testID={`level-${l}`}
                  />
                )
              })}
              {single.map((u, i) => (
                <Row
                  key={u.hash}
                  label={u.title}
                  description={t('dl.meta', { level: u.entry.level, size: size(u.bytes) })}
                  right={<RowAction icon="trash-2" label={t('dl.remove')} onPress={() => downloads.remove(u)} />}
                  last={i === single.length - 1}
                  testID={`kept-${u.id}`}
                />
              ))}
            </Section>
          </View>
        )}
      </KitScreenScroll>
    </View>
  )
}
