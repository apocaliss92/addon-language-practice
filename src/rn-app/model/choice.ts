/** What the app does with the two places the chosen pair is kept: this device's storage and the hub. */
export interface ChoiceDecision {
  /** The pair to work on; null when neither place has one. */
  readonly pair: string | null
  /** The hub has not got `pair` yet (it holds none, or another): send it. */
  readonly sendToHub: boolean
  /** This device has not got `pair`: write it. */
  readonly writeToDevice: boolean
}

/**
 * The choice belongs to the person, so the hub's copy is the one that follows them: when it has one it is used, and the
 * device is brought in line. When the hub has none (a person who chose before the hub kept it) the device's choice is
 * sent. `hub` is `undefined` when the hub could not be asked: the device's choice stands and nothing is sent.
 */
export function reconcileChoice(device: string | null, hub: string | null | undefined): ChoiceDecision {
  if (hub === undefined) return { pair: device, sendToHub: false, writeToDevice: false }
  if (hub !== null) return { pair: hub, sendToHub: false, writeToDevice: device !== hub }
  return { pair: device, sendToHub: device !== null, writeToDevice: false }
}
