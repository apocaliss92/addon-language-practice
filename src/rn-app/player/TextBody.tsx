import { useReducer, useRef } from 'react'
import { Pressable, TextInput, View } from 'react-native'
import { Icon } from '@dominevo/viewer-kit'
import { SPACE_TILE, usedTiles, type LetterTiles } from '../model/answer-letters.js'
import { selectionOf, startTyping, typingStep, type TypingEvent } from '../model/answer-typing.js'
import { useTheme } from '../theme.js'
import { LetterTile, TOUCH_TARGET } from '../ui.js'
import type { Translate } from '../i18n/index.js'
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

/** What a screen reader says for a tile. */
function tileLabel(tile: string, t: Translate): string {
  if (tile === SPACE_TILE) return t('player.letterSpace')
  if (/^['‘’ʼ]$/u.test(tile)) return t('player.letterApostrophe')
  if (/^[-‐‑]$/u.test(tile)) return t('player.letterHyphen')
  return t('player.letter', { letter: tile })
}

/**
 * The typed answer, and under it the letters to write it with. Accents and capitals are the learner's to write:
 * nothing is corrected as they type. The keyboard and the tiles write the same text, and which tiles are spent
 * is read from that text, so the two can be mixed freely.
 *
 * The exact letters of a word always go to the end and the delete button takes the last one, so the two agree
 * and the cursor of the field plays no part. The hidden letters under a sentence go where the cursor is.
 */
export function TextBody({ value, locked, tall, letters, onChange, onSubmit }: TextBodyProps): React.JSX.Element {
  const t = useAppT()
  const { colors, radius, spacing, typography } = useTheme()
  // Ahead of `value` between a tap and the drawing that follows it: a tile writes from here (`answer-typing`).
  const typing = useRef(startTyping(value))
  typing.current = typingStep(typing.current, { kind: 'shown', text: value })
  const [, redraw] = useReducer((drawn: number) => drawn + 1, 0)
  const act = (event: TypingEvent): void => {
    const before = typing.current
    const after = typingStep(before, event)
    typing.current = after
    if (after.text !== before.text) onChange(after.text)
    // The field is let go of (or held) with no change of text: nothing else would draw it.
    else if (selectionOf(after)?.start !== selectionOf(before)?.start) redraw()
  }
  const exact = letters?.kind === 'exact'
  const special = letters?.kind === 'special'
  const used = letters !== null && exact ? usedTiles(value, letters.tiles) : []
  // Driven only for the one write of a hidden letter in the middle of the text; the field has its cursor back at its next report.
  const driven = special ? selectionOf(typing.current) : null
  return (
    <View style={{ gap: spacing.xl }}>
      <View style={{ flexDirection: 'row', alignItems: tall ? 'flex-start' : 'center', borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.surface, borderRadius: radius.xl }}>
        <TextInput
          value={value}
          onChangeText={(text) => act({ kind: 'typed', text })}
          {...(special ? { onSelectionChange: (event) => act({ kind: 'selection', caret: event.nativeEvent.selection }) } : {})}
          {...(driven === null ? {} : { selection: driven })}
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
          <Pressable accessibilityRole="button" accessibilityLabel={t('player.deleteLetter')} onPress={() => act({ kind: 'erase' })} testID="letter-delete" style={{ width: TOUCH_TARGET, height: TOUCH_TARGET, marginRight: spacing.sm, alignItems: 'center', justifyContent: 'center' }}>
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
              label={tileLabel(tile, t)}
              {...(tile === SPACE_TILE ? { icon: 'space' } : {})}
              used={locked || used[i] === true}
              disabled={locked}
              onPress={() => act({ kind: 'tile', letter: tile, tiles: letters.kind })}
              testID={`letter-${i}`}
            />
          ))}
        </View>
      )}
    </View>
  )
}
