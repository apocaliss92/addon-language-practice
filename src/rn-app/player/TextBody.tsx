import { useRef } from 'react'
import { Pressable, TextInput, View } from 'react-native'
import { Icon } from '@dominevo/viewer-kit'
import { SPACE_TILE, dropLastLetter, insertLetter, usedTiles, type Caret, type LetterTiles } from '../model/answer-letters.js'
import { useTheme } from '../theme.js'
import { LetterTile, TOUCH_TARGET } from '../ui.js'
import { useAppT } from '../use-t.js'

export interface TextBodyProps {
  readonly value: string
  readonly locked: boolean
  readonly tall: boolean
  /** The tiles under the field, mixed once for this showing; null when the answer has none. */
  readonly letters: LetterTiles | null
  readonly onChange: (text: string) => void
  /** The keyboard's own button: check the answer. */
  readonly onSubmit: () => void
}

/**
 * The typed answer, and under it the letters to write it with. Accents and capitals are the learner's to write:
 * nothing is corrected as they type. The keyboard and the tiles write the same text, and which tiles are spent
 * is read from that text, so the two can be mixed freely.
 */
export function TextBody({ value, locked, tall, letters, onChange, onSubmit }: TextBodyProps): React.JSX.Element {
  const t = useAppT()
  const { colors, radius, spacing, typography } = useTheme()
  // Where the field last said its cursor is; null = at the end (a tile or the delete button just wrote the text).
  const caret = useRef<Caret | null>(null)
  const exact = letters?.kind === 'exact'
  const used = letters !== null && exact ? usedTiles(value, letters.tiles) : []
  const write = (letter: string): void => {
    onChange(insertLetter(value, letter, caret.current).text)
    caret.current = null
  }
  const erase = (): void => {
    onChange(dropLastLetter(value))
    caret.current = null
  }
  return (
    <View style={{ gap: spacing.xl }}>
      <View style={{ flexDirection: 'row', alignItems: tall ? 'flex-start' : 'center', borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.surface, borderRadius: radius.xl }}>
        <TextInput
          value={value}
          onChangeText={onChange}
          onSelectionChange={(event) => {
            caret.current = event.nativeEvent.selection
          }}
          editable={!locked}
          autoCorrect={false}
          autoCapitalize="none"
          placeholder={t('player.typeAnswer')}
          placeholderTextColor={colors.foregroundDisabled}
          multiline={tall}
          returnKeyType="done"
          blurOnSubmit
          onSubmitEditing={onSubmit}
          accessibilityLabel={t('player.typeAnswer')}
          testID="answer-field"
          style={{
            flex: 1,
            color: colors.foreground,
            fontSize: typography.size.xl,
            padding: spacing.lg,
            minHeight: tall ? spacing['3xl'] * 3 : spacing['3xl'] + spacing['2xl'],
            textAlignVertical: tall ? 'top' : 'center',
          }}
        />
        {exact && !locked && value !== '' ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('player.deleteLetter')} onPress={erase} testID="letter-delete" style={{ width: TOUCH_TARGET, height: TOUCH_TARGET, marginRight: spacing.sm, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="delete" size={typography.size.xl + spacing.sm} color={colors.foregroundMuted} />
          </Pressable>
        ) : null}
      </View>
      {letters === null ? null : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
          {letters.tiles.map((tile, i) => (
            <LetterTile
              key={`${tile}-${i}`}
              glyph={tile}
              label={tile === SPACE_TILE ? t('player.letterSpace') : t('player.letter', { letter: tile })}
              {...(tile === SPACE_TILE ? { icon: 'space' } : {})}
              used={locked || used[i] === true}
              disabled={locked}
              onPress={() => write(tile)}
              testID={`letter-${i}`}
            />
          ))}
        </View>
      )}
    </View>
  )
}
