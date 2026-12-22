import { describe, expect, it } from 'vitest'
import { pageOf } from '../paging.js'

const groups = [
  { title: 'A', rows: [1, 2, 3] },
  { title: 'B', rows: [4, 5] },
  { title: 'C', rows: [6] },
]

describe('a long list, shown in pages', () => {
  it('cuts after `limit` rows, inside a group, and says how many are left', () => {
    const page = pageOf(groups, 4)
    expect(page.groups).toEqual([
      { title: 'A', rows: [1, 2, 3], total: 3 },
      { title: 'B', rows: [4], total: 2 },
    ])
    expect(page.left).toBe(2)
  })
  it('shows everything when it fits, with nothing left', () => {
    const page = pageOf(groups, 50)
    expect(page.groups.map((g) => g.rows.length)).toEqual([3, 2, 1])
    expect(page.left).toBe(0)
  })
  it('an empty list is empty, not a page of nothing', () => {
    expect(pageOf([], 10)).toEqual({ groups: [], left: 0 })
    expect(pageOf([{ title: 'A', rows: [] }], 10)).toEqual({ groups: [], left: 0 })
  })
})
