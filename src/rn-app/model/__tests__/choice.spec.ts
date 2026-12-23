import { describe, expect, it } from 'vitest'
import { reconcileChoice } from '../choice.js'

describe('reconcileChoice', () => {
  it('follows the person to a new phone: the hub has the pair, the device has none', () => {
    expect(reconcileChoice(null, 'it-de')).toEqual({ pair: 'it-de', sendToHub: false, writeToDevice: true })
  })

  it('the hub wins over an older choice on this device, and the device is brought in line', () => {
    expect(reconcileChoice('en-it', 'it-de')).toEqual({ pair: 'it-de', sendToHub: false, writeToDevice: true })
  })

  it('agreeing places change nothing', () => {
    expect(reconcileChoice('it-de', 'it-de')).toEqual({ pair: 'it-de', sendToHub: false, writeToDevice: false })
  })

  it('a choice made before the hub kept it is sent once', () => {
    expect(reconcileChoice('it-de', null)).toEqual({ pair: 'it-de', sendToHub: true, writeToDevice: false })
  })

  it('nothing chosen anywhere sends nothing', () => {
    expect(reconcileChoice(null, null)).toEqual({ pair: null, sendToHub: false, writeToDevice: false })
  })

  it('a hub that cannot be asked leaves the device choice standing and sends nothing', () => {
    expect(reconcileChoice('it-de', undefined)).toEqual({ pair: 'it-de', sendToHub: false, writeToDevice: false })
    expect(reconcileChoice(null, undefined)).toEqual({ pair: null, sendToHub: false, writeToDevice: false })
  })
})
