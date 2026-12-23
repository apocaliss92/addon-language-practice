import { PLAN_SIZE } from './today/plan.js'

/** The review of ten minutes holds `PLAN_SIZE[10]` exercises: that is the pace a lesson's exercises are counted at. */
const EXERCISES_PER_MINUTE = PLAN_SIZE[10] / 10

/** About how many minutes `exercises` take, never less than one. */
export const minutesFor = (exercises: number): number => Math.max(1, Math.round(exercises / EXERCISES_PER_MINUTE))
