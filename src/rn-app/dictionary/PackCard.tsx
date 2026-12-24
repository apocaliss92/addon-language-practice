import { Text, View } from 'react-native'
import { Button } from '../kit.js'
import { useConfirm } from '@dominevo/viewer-kit'
import { packRemoveConfirmOf, type PackCard as PackCardView } from '../model/dictionary/pack-card.js'
import { Notice } from '../path/Notice.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import type { PackDownload } from './use-pack-download.js'

/**
 * The full dictionary of a pair on the hub: what it is, then one step at a time, each asked by the person
 * (what would be downloaded, the download, stopping it, trying again from the start or putting a failure
 * away, a newer dictionary, removing the installed one after a question). Everything runs on the hub; this
 * card only shows the hub's state (`packCardOf`, `installedCardOf`), and removing is offered only when the
 * hub says this person may: the app never works out who is an administrator.
 */
export function PackCard({ card, download }: { readonly card: PackCardView; readonly download: PackDownload }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, radius, typography } = useTheme()
  const confirm = useConfirm()
  const remove = (): void => {
    void confirm(packRemoveConfirmOf(t)).then((yes) => {
      if (yes) download.ask('remove')
    })
  }
  const line = (text: string, testID?: string): React.JSX.Element => <Text {...(testID === undefined ? {} : { testID })} style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{text}</Text>
  return (
    <View testID="dict-pack" style={{ gap: spacing.lg, padding: spacing.xl, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
      <Text style={{ color: colors.foreground, fontSize: typography.size.lg, fontWeight: typography.weight.bold }}>{t('dict.pack.title')}</Text>
      {card.kind === 'ask' ? (
        <>
          {line(t('dict.pack.body'))}
          <Button label={t('dict.pack.ask')} kind="secondary" busy={download.asking} onPress={() => download.ask('offer')} testID="dict-pack-ask" />
        </>
      ) : null}
      {card.kind === 'update' ? (
        <>
          {line(t('dict.pack.update'), 'dict-pack-update')}
          <Button label={t('dict.pack.ask')} kind="secondary" busy={download.asking} onPress={() => download.ask('offer')} testID="dict-pack-ask" />
        </>
      ) : null}
      {card.kind === 'installed' ? (
        <>
          {line(t('dict.pack.installed'), 'dict-pack-installed')}
          {card.canRemove ? <Button label={t('dict.pack.remove')} kind="secondary" busy={download.asking} onPress={remove} testID="dict-pack-remove" /> : line(t('dict.pack.adminRemoves'), 'dict-pack-admin-removes')}
        </>
      ) : null}
      {card.kind === 'looking' ? (
        <>
          {line(t('dict.pack.looking'), 'dict-pack-looking')}
          <Button label={t('dict.pack.cancel')} kind="secondary" onPress={() => download.ask('cancel')} testID="dict-pack-cancel" />
        </>
      ) : null}
      {card.kind === 'confirm' ? (
        <>
          {line(t(card.size === null ? 'dict.pack.confirmHere' : card.update ? 'dict.pack.confirmUpdate' : 'dict.pack.confirm'))}
          <Button label={card.size === null ? t('dict.pack.install') : t('dict.pack.download', { size: card.size })} busy={download.asking} onPress={() => download.ask('download')} testID="dict-pack-download" />
          <Button label={t('dict.pack.cancel')} kind="secondary" onPress={() => download.ask('cancel')} testID="dict-pack-cancel" />
        </>
      ) : null}
      {card.kind === 'running' ? (
        <>
          {line(t('dict.pack.running', { received: card.received, size: card.size, percent: card.percent }), 'dict-pack-running')}
          <Button label={t('dict.pack.cancel')} kind="secondary" onPress={() => download.ask('cancel')} testID="dict-pack-cancel" />
        </>
      ) : null}
      {card.kind === 'failed' ? (
        <>
          <Notice icon="triangle-alert" text={t(`dict.pack.failed.${card.reason}`)} testID={`dict-pack-failed-${card.reason}`} />
          <Button label={t('common.retry')} busy={download.asking} onPress={() => download.ask('offer')} testID="dict-pack-retry" />
          <Button label={t('dict.pack.dismiss')} kind="secondary" onPress={() => download.ask('cancel')} testID="dict-pack-dismiss" />
        </>
      ) : null}
      {download.stale ? <Notice icon="wifi-off" text={t('dict.pack.stale')} testID="dict-pack-stale" /> : null}
      {download.unreached ? <Notice icon="wifi-off" text={t('dict.pack.unreached')} testID="dict-pack-unreached" /> : null}
    </View>
  )
}
