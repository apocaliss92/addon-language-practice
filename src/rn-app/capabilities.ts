/**
 * What the device can do for the exercises that need more than the screen. Each flag is a capability
 * check the exercise reads, so the day a host module appears the change is here and nowhere else.
 *
 * Today no host module offers either: the host's module list (`RN_PLUGIN_HOST_MODULES`) has no text to
 * speech and no speech recognition, so a listening exercise shows its sentence and a pronunciation
 * exercise is self-assessed. Both gaps are named in the README.
 */
export interface DeviceCapabilities {
  /** The device speaks a sentence aloud. */
  readonly speak: boolean
  /** The device listens to the learner and scores what it heard. */
  readonly recognise: boolean
}

export const DEVICE_CAPABILITIES: DeviceCapabilities = { speak: false, recognise: false }
