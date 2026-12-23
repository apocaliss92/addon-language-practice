/**
 * What the phone can do for the exercises that need more than the screen, as the models read it: a yes or a no.
 * It is never a constant. The phone answers once the app is running (`voice.tsx`), the answer can change when the
 * learner installs a voice, and `model/voice/status.ts` turns what the phone said into this. A lesson takes the value
 * it opened with and keeps it to its end, so an answer that arrives later changes nothing half-way.
 */
export interface DeviceCapabilities {
  /** The phone speaks a sentence aloud, in the course's language. */
  readonly speak: boolean
  /** The phone listens to the learner and says what it heard, in the course's language. */
  readonly recognise: boolean
}
