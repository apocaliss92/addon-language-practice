/**
 * The one switch for everything a language model does in this addon, on the phone and on the hub. Today that
 * is the extra lesson: its part of Settings and the `extra-lesson` route. Off, nothing of it is drawn, no model
 * is asked and the route answers like one that does not exist. The code stays, to be switched on again.
 * Speech recognition and the dictionaries downloaded from the release are not part of it.
 */
export const AI_FEATURES_ENABLED: boolean = false
