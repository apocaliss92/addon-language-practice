import { Section } from '@dominevo/viewer-kit'
import { Row } from '../kit.js'
import type { GroupStats } from '../model/today/stats.js'
import { plural } from '../plural.js'
import { useAppT } from '../use-t.js'

export const GROUP_ICONS = { due: 'hourglass', mistakes: 'rotate-ccw', rest: 'shuffle' } as const

/** The three groups of the review, in the order they are asked: what each holds, and how far it is while the review is under way. */
export function PlanList({ stats, started, finished }: { readonly stats: readonly GroupStats[]; readonly started: boolean; readonly finished: boolean }): React.JSX.Element {
  const t = useAppT()
  const shown = stats.filter((s) => s.total > 0)
  return (
    <Section title={finished ? undefined : t('today.inside')}>
      {shown.map((group, i) => {
        const value = finished
          ? group.id === 'mistakes' && group.graded > 0
            ? t(`today.rightOf.${group.right === 1 ? 'one' : 'other'}`, { right: group.right, graded: group.graded })
            : plural(t, 'today.reviewed', group.done)
          : started && group.done > 0
            ? t('today.groupProgress', { done: group.done, total: group.total })
            : String(group.total)
        return <Row key={group.id} icon={GROUP_ICONS[group.id]} label={t(`today.group.${group.id}`)} {...(finished ? {} : { description: t(`today.group.${group.id}Hint`) })} value={value} last={i === shown.length - 1} testID={`today-group-${group.id}`} />
      })}
    </Section>
  )
}
