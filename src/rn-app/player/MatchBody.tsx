import { Pressable, Text, View, useWindowDimensions } from 'react-native'
import { Icon } from '@dominevo/viewer-kit'
import { isStacked, pairNumber, rightPairNumber, tapLeft, tapRight, type MatchState } from '../model/match.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { Row } from '../kit.js'
import { ListGroup } from '../review/ListGroup.js'
import { ListenButton } from '../voice/ListenButton.js'

export interface MatchBodyProps {
  readonly pairs: readonly { readonly left: string; readonly right: string }[]
  readonly state: MatchState
  /** Indices of `pairs`, in the order the right-hand words are shown. */
  readonly rightOrder: readonly number[]
  /** After the check the pairs are locked and each one says right or wrong. */
  readonly checked: boolean
  readonly onChange: (state: MatchState) => void
}

interface CellProps {
  readonly label: string
  readonly number: number | null
  readonly waiting: boolean
  readonly verdict: 'right' | 'wrong' | null
  readonly locked: boolean
  readonly onPress: () => void
}

function Cell({ label, number, waiting, verdict, locked, onPress }: CellProps): React.JSX.Element {
  const { colors, radius, spacing, typography } = useTheme()
  const t = useAppT()
  const tone = verdict === 'right' ? colors.success : verdict === 'wrong' ? colors.danger : number !== null || waiting ? colors.primary : colors.border
  const word = verdict === 'right' ? t('player.optionRight') : verdict === 'wrong' ? t('player.optionWrong') : null
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[number === null ? null : String(number), label, word].filter((part) => part !== null).join(', ')}
      accessibilityState={{ selected: waiting, disabled: locked }}
      disabled={locked}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: spacing['3xl'] + spacing['2xl'], padding: spacing.md, borderRadius: radius.xl, borderWidth: number !== null || waiting || verdict !== null ? 2 : 1, borderColor: tone, backgroundColor: colors.surface }}
    >
      {number === null ? null : (
        <View style={{ minWidth: typography.size.xl + spacing.md, alignItems: 'center', borderRadius: radius.pill, backgroundColor: colors.surfaceHover }}>
          <Text style={{ color: colors.foreground, fontSize: typography.size.md, fontWeight: typography.weight.bold }}>{number}</Text>
        </View>
      )}
      <Text style={{ flexShrink: 1, flexGrow: 1, minWidth: 0, color: colors.foreground, fontSize: typography.size.md }}>{label}</Text>
      {verdict === 'right' ? <Icon name="check" size={typography.size.lg} color={colors.success} /> : null}
      {verdict === 'wrong' ? <Icon name="x" size={typography.size.lg} color={colors.danger} /> : null}
    </Pressable>
  )
}

/**
 * Two columns: the learned-language words in their order, the meanings shuffled; a pair carries the same number on both sides.
 * The tiles are too narrow for a play button beside the word, so the words are listed under the pairs once they are checked,
 * each with its meaning and its play button.
 */
export function MatchBody({ pairs, state, rightOrder, checked, onChange }: MatchBodyProps): React.JSX.Element {
  const { spacing } = useTheme()
  const t = useAppT()
  const { fontScale } = useWindowDimensions()
  // A word too long for a half-width column (at the learner's text size) puts the meanings under the words: nothing is ever cut.
  const stacked = isStacked(pairs, fontScale)
  const verdictOf = (left: number): 'right' | 'wrong' | null => (checked ? (state.pairs[left] === left ? 'right' : 'wrong') : null)
  return (
    <View style={{ gap: spacing.xl }}>
    <View style={{ flexDirection: stacked ? 'column' : 'row', gap: stacked ? spacing['2xl'] : spacing.lg }}>
      <View style={stacked ? { gap: spacing.lg } : { flex: 1, gap: spacing.lg }}>
        {pairs.map((pair, left) => (
          <Cell key={pair.left} label={pair.left} number={pairNumber(state, left)} waiting={state.pending === left} verdict={verdictOf(left)} locked={checked} onPress={() => onChange(tapLeft(state, left))} />
        ))}
      </View>
      <View style={stacked ? { gap: spacing.lg } : { flex: 1, gap: spacing.lg }}>
        {rightOrder.map((right) => {
          const owner = state.pairs.indexOf(right)
          return <Cell key={pairs[right]?.right} label={pairs[right]?.right ?? ''} number={rightPairNumber(state, right)} waiting={false} verdict={owner < 0 ? null : verdictOf(owner)} locked={checked} onPress={() => onChange(tapRight(state, right))} />
        })}
      </View>
    </View>
      {checked ? (
        <ListGroup title={t('listen.words')} testID="match-words">
          {pairs.map((pair, i) => (
            <Row key={pair.left} label={pair.left} description={pair.right} right={<ListenButton text={pair.left} place="exercise.match" testID={`match-play-${i}`} />} last={i === pairs.length - 1} />
          ))}
        </ListGroup>
      ) : null}
    </View>
  )
}
