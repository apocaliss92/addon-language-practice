/** A group of rows under a title, as the lists show them. */
export interface RowGroup<Row> {
  readonly title: string
  readonly rows: readonly Row[]
}

/** The part of a group a page shows, with the size of the whole group. */
export interface PagedGroup<Row> extends RowGroup<Row> {
  readonly total: number
}

export interface Page<Row> {
  readonly groups: readonly PagedGroup<Row>[]
  /** How many rows are not in this page. */
  readonly left: number
}

/** The first `limit` rows of the groups, in order, cut inside a group where the limit falls: long lists render a page, then more on request. */
export function pageOf<Row>(groups: readonly RowGroup<Row>[], limit: number): Page<Row> {
  let room = limit
  let left = 0
  const shown: PagedGroup<Row>[] = []
  for (const group of groups) {
    const take = Math.min(room, group.rows.length)
    room -= take
    left += group.rows.length - take
    if (take > 0) shown.push({ title: group.title, rows: group.rows.slice(0, take), total: group.rows.length })
  }
  return { groups: shown, left }
}
