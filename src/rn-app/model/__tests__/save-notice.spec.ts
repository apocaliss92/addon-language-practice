import { describe, expect, it } from 'vitest'
import { hubBehind, saveNotice } from '../save-notice.js'

describe('what the learner is told about saving', () => {
  it('says nothing when the phone and the hub both have the answers', () => {
    expect(saveNotice({ saveFailed: false, syncPending: false })).toBeNull()
  })

  it('says the answers are on the phone only while the hub has not taken them', () => {
    expect(saveNotice({ saveFailed: false, syncPending: true })).toBe('hub')
  })

  it('says not saved when the phone could not write them, even if the hub is also behind', () => {
    expect(saveNotice({ saveFailed: true, syncPending: false })).toBe('phone')
    expect(saveNotice({ saveFailed: true, syncPending: true })).toBe('phone')
  })
})

describe('when the hub is behind', () => {
  it('is behind only when there are answers it has not taken: queued operations, or a document to compare', () => {
    // a failed contact with nothing queued: nothing to send
    expect(hubBehind({ outbox: [], dirty: false })).toBe(false)
    expect(hubBehind({ outbox: [], dirty: undefined })).toBe(false)
    expect(hubBehind({ outbox: [{}], dirty: false })).toBe(true)
    expect(hubBehind({ outbox: [], dirty: true })).toBe(true)
  })
})
