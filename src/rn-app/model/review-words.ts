import type { Exercise } from '../../shared/content-schema.js'
import { recogniseCard } from '../../shared/id-maps.js'

/**
 * The review cards one finished exercise brings: the items it names, each as the card it is first
 * learned as. An exercise that names nothing (an extra lesson's) brings none, and a skipped one is
 * never asked here.
 */
export function cardsMetIn(exercise: Exercise): readonly { readonly id: string }[] {
  return exercise.items.map((item) => ({ id: recogniseCard(item) }))
}
