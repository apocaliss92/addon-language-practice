import { Pressable, Text, TextInput, View } from 'react-native'
import { Icon } from '@dominevo/viewer-kit'
import { MAX_NOTE_LENGTH, MAX_NOTES } from '../../shared/notes.js'
import { Button } from '../kit.js'
import { useTheme } from '../theme.js'
import { TOUCH_TARGET } from '../ui.js'
import { useAppT } from '../use-t.js'
import { ListenLine } from '../voice/ListenButton.js'
import type { CardHelpState } from './use-card-help.js'

/** The note as it is kept, with the way to change it. */
function SavedNote({ note, onEdit }: { readonly note: string; readonly onEdit: () => void }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography, radius } = useTheme()
  return (
    <View testID="card-note" style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, paddingLeft: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surfaceHover }}>
      <View style={{ flex: 1, gap: spacing.xs, paddingVertical: spacing.lg }}>
        <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t('card.note')}</Text>
        <Text testID="card-note-text" style={{ color: colors.foreground, fontSize: typography.size.lg }}>{note}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={t('card.noteEdit')} onPress={onEdit} testID="card-note-edit" style={{ width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="pencil" size={typography.size.xl} color={colors.foregroundMuted} />
      </Pressable>
    </View>
  )
}

/** The field of the note. What is typed is a draft: the card's bar asks to save it or leave it. */
function NoteField({ draft, full, onWrite }: { readonly draft: string; readonly full: boolean; readonly onWrite: (text: string) => void }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography, radius } = useTheme()
  return (
    <View style={{ gap: spacing.sm }}>
      <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t('card.note')}</Text>
      {/* React Native's own input: the host kit's text field is one line, and its only multiline field lives inside a form sheet, not on a card. */}
      <TextInput
        value={draft}
        onChangeText={onWrite}
        multiline
        maxLength={MAX_NOTE_LENGTH}
        placeholder={t('card.notePlaceholder')}
        placeholderTextColor={colors.foregroundDisabled}
        accessibilityLabel={t('card.note')}
        testID="card-note-field"
        style={{ color: colors.foreground, fontSize: typography.size.lg, padding: spacing.lg, minHeight: spacing['3xl'] * 2, textAlignVertical: 'top', borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.background }}
      />
      {full ? (
        <Text accessibilityRole="alert" testID="card-note-full" style={{ color: colors.foreground, fontSize: typography.size.md }}>{t('card.noteFull', { max: MAX_NOTES })}</Text>
      ) : draft === '' ? null : (
        <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t('card.noteLeft', { n: draft.length, max: MAX_NOTE_LENGTH })}</Text>
      )}
    </View>
  )
}

/** Under the answer of a card: the learner's note when there is one, and, for a word missed many times, other sentences and a place to write the note. */
export function CardHelp({ help }: { readonly help: CardHelpState }): React.JSX.Element | null {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  if (!help.offered && help.note === null) return null
  return (
    <View style={{ gap: spacing.lg, paddingTop: spacing.lg }}>
      {help.offered && !help.open ? <Button label={t('card.help')} kind="secondary" onPress={help.show} testID="card-help" /> : null}
      {help.sentences.length === 0 ? null : (
        <View testID="card-sentences" style={{ gap: spacing.lg }}>
          <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t('card.moreSentences')}</Text>
          {help.sentences.map((sentence, i) => (
            <View key={sentence.text} style={{ gap: spacing.xs }}>
              <ListenLine text={sentence.text} place={`card.more.${i}`} testID={`card-play-more-${i}`}>
                <Text style={{ color: colors.foreground, fontSize: typography.size.lg }}>{sentence.text}</Text>
              </ListenLine>
              <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{sentence.translation}</Text>
            </View>
          ))}
        </View>
      )}
      {help.draft !== null ? <NoteField draft={help.draft} full={help.full} onWrite={help.write} /> : help.note === null ? null : <SavedNote note={help.note} onEdit={help.edit} />}
    </View>
  )
}
