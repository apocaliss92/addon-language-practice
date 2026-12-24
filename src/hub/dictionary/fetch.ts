/**
 * The requests of a pack download. Redirects are followed here, one address at a time, so each is checked
 * before it is asked (`permits`: https, and only the hosts a download needs), and one limit covers every wait:
 * a place that sends nothing for `stallMs` is given up, whether it is the answer's headers or the next
 * bytes of a body that do not arrive.
 */
import type { PackFailure } from '../../shared/dictionary/download.js'

const MAX_REDIRECTS = 5

export class Failure extends Error {
  constructor(readonly reason: PackFailure, detail: string) {
    super(detail)
  }
}
export class Cancelled extends Error {}

export const said = (error: unknown): string => (error instanceof Error ? error.message : String(error))
/** Why an address is not asked: it is not https, or it is a host a download has no business with. */
export type Refusal = 'insecure' | 'host'

/** The hosts a release asset is served from besides the host of the release address: where it redirects. */
const ASSET_HOSTS = ['github.com', 'githubusercontent.com'] as const
const within = (host: string, domain: string): boolean => host === domain || host.endsWith(`.${domain}`)

/**
 * What a download may ask: https only, and only the host of the release address or a host the release
 * redirects its files to. A redirect anywhere else is refused, so the hub is never sent to an address
 * somebody else chose.
 */
export function releaseOnly(baseUrl: string): (url: URL) => Refusal | null {
  let base: string | null = null
  try {
    base = new URL(baseUrl).hostname
  } catch {
    // An address that is none permits nothing but the asset hosts; the request for it fails by itself.
  }
  return (url) => {
    if (url.protocol !== 'https:') return 'insecure'
    return url.hostname === base || ASSET_HOSTS.some((domain) => within(url.hostname, domain)) ? null : 'host'
  }
}

export interface PackFetcher {
  /** A GET that ends on an answer 200; every other end is a `Failure`, and an aborted signal a `Cancelled`. */
  get(address: string, signal: AbortSignal): Promise<Response>
  /** The body, chunk by chunk. */
  chunks(response: Response, signal: AbortSignal): AsyncGenerator<Uint8Array>
}

export interface PackFetcherOptions {
  readonly permits: (url: URL) => Refusal | null
  readonly stallMs: number
}

export function createPackFetcher({ permits, stallMs }: PackFetcherOptions): PackFetcher {
  /** One request, given up when no answer starts within `stallMs`. */
  async function answerOf(url: URL, signal: AbortSignal): Promise<Response> {
    const waited = new AbortController()
    const timer = setTimeout(() => waited.abort(), stallMs)
    try {
      return await fetch(url, { redirect: 'manual', signal: AbortSignal.any([signal, waited.signal]) })
    } catch (error) {
      if (signal.aborted) throw new Cancelled()
      throw new Failure('network', waited.signal.aborted ? `no answer for ${stallMs} ms` : said(error))
    } finally {
      clearTimeout(timer)
    }
  }

  const drop = async (response: Response): Promise<void> => {
    await response.body?.cancel().catch(() => undefined)
  }

  async function get(address: string, signal: AbortSignal): Promise<Response> {
    let url = new URL(address)
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const refused = permits(url)
      if (refused === 'insecure') throw new Failure('insecure', `${url.protocol}//${url.host} is not an https address`)
      if (refused === 'host') throw new Failure('host', `${url.host} is not a host the packs are served from`)
      const response = await answerOf(url, signal)
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location')
        await drop(response)
        if (location === null) throw new Failure('network', `a redirect (${response.status}) with no address`)
        try {
          url = new URL(location, url)
        } catch {
          throw new Failure('network', `a redirect (${response.status}) to something that is not an address`)
        }
        continue
      }
      if (response.status === 404) {
        await drop(response)
        throw new Failure('not-published', `${url.pathname} is not published`)
      }
      if (response.status !== 200) {
        await drop(response)
        throw new Failure('network', `the place of the packs answered ${response.status}`)
      }
      return response
    }
    throw new Failure('network', 'too many redirects')
  }

  async function* chunks(response: Response, signal: AbortSignal): AsyncGenerator<Uint8Array> {
    const reader = response.body?.getReader()
    if (reader === undefined) return
    try {
      for (;;) {
        let timer: ReturnType<typeof setTimeout> | undefined
        const stalled = new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Failure('network', `nothing arrived for ${stallMs} ms`)), stallMs)
        })
        let read: Awaited<ReturnType<typeof reader.read>>
        try {
          read = await Promise.race([reader.read(), stalled])
        } catch (error) {
          if (signal.aborted) throw new Cancelled()
          throw error instanceof Failure ? error : new Failure('network', said(error))
        } finally {
          clearTimeout(timer)
        }
        if (read.done) return
        yield read.value
      }
    } finally {
      await reader.cancel().catch(() => undefined)
    }
  }

  return { get, chunks }
}
