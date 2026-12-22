import { SegmentedTabs } from '@dominevo/viewer-kit'
import type { ReviewMinutes } from '../../shared/progress.js'
import { useAppT } from '../use-t.js'

const LENGTHS = [5, 10, 15] as const
const ID_OF = { 5: '5', 10: '10', 15: '15' } as const
type LengthId = (typeof ID_OF)[ReviewMinutes]

/** The three lengths of a review as one segmented control. Only the daily review is timed, and nothing counts down. */
export function LengthPicker({ value, onChange }: { readonly value: ReviewMinutes; readonly onChange: (minutes: ReviewMinutes) => void }): React.JSX.Element {
  const t = useAppT()
  const options = LENGTHS.map((n) => ({ id: ID_OF[n], label: t('today.lengthOption', { n }) }))
  const pick = (id: LengthId): void => {
    const picked = LENGTHS.find((n) => ID_OF[n] === id)
    if (picked !== undefined) onChange(picked)
  }
  return <SegmentedTabs<LengthId> options={options} value={ID_OF[value]} onChange={pick} testID="length-picker" scrollable={false} />
}
