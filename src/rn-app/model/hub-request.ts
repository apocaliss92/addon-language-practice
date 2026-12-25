/** How long an answer of the hub is waited for, body included. */
export const HUB_LIMIT_MS = 30_000
/** The extra lesson is written by the hub's language model while the app waits. */
export const EXTRA_LESSON_LIMIT_MS = 180_000

/** The hub did not answer in time: as unreachable as a hub that is off. */
export class HubTimeout extends Error {
  constructor(what: string, limitMs: number) {
    super(`${what} was not answered in ${Math.round(limitMs / 1000)} s`)
    this.name = 'HubTimeout'
  }
}

/** Runs a request and ends it after the limit, also when the runtime does not end it on the abort. */
export async function withLimit<T>(what: string, limitMs: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new HubTimeout(what, limitMs))
      controller.abort()
    }, limitMs)
  })
  try {
    return await Promise.race([run(controller.signal), late])
  } finally {
    clearTimeout(timer)
  }
}
