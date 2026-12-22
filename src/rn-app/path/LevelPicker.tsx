import { Pressable, Text, View } from 'react-native'
import type { Level } from '../../shared/content-schema.js'
import { useTheme } from '../theme.js'
import { Bar } from './Bar.js'

export interface LevelTab {
  readonly level: Level
  /** The line under the level: a percent, a count of units, or a word (`none`, `update`). Always text, never only a bar. */
  readonly caption: string
  /** The bar under the level; null draws none (a level that has nothing to show, or the offline form). */
  readonly fraction: number | null
}

/** The levels of the pair side by side: tap one to see its units. The chosen one is filled; the others show how far they are. */
export function LevelPicker({ tabs, selected, onSelect }: { readonly tabs: readonly LevelTab[]; readonly selected: Level; readonly onSelect: (level: Level) => void }): React.JSX.Element {
  const { colors, spacing, radius, typography } = useTheme()
  return (
    <View style={{ flexDirection: 'row', padding: spacing.sm, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
      {tabs.map((tab) => {
        const active = tab.level === selected
        return (
          <Pressable
            key={tab.level}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${tab.level}, ${tab.caption}`}
            testID={`level-${tab.level}`}
            onPress={() => onSelect(tab.level)}
            style={{ flex: 1, alignItems: 'center', gap: spacing.md, paddingVertical: spacing.lg, paddingHorizontal: spacing.sm, borderRadius: radius.lg, backgroundColor: active ? colors.primary : colors.surface }}
          >
            <Text style={{ color: active ? colors.primaryForeground : colors.foregroundMuted, fontSize: typography.size.xl, fontWeight: typography.weight.bold }}>{tab.level}</Text>
            <View style={{ alignSelf: 'stretch', paddingHorizontal: spacing.md }}>{tab.fraction === null ? <View style={{ height: spacing.md }} /> : <Bar fraction={tab.fraction} onFill={active} />}</View>
            <Text style={{ color: active ? colors.primaryForeground : colors.foregroundMuted, fontSize: typography.size.md }}>
              {tab.caption}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}
