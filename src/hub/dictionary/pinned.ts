/**
 * The packs this version of the addon downloads, and where from. The list is written by the pack build
 * (`npm run dictionary:build -- --out <folder> --pin <release tag>`): file names, sizes, SHA-256 and the
 * tag of the release that publishes exactly those files. Nothing about the packs is read from the network:
 * the hub asks the release for the files only, never past the size pinned here, and takes a file only when
 * it has the pinned checksum.
 *
 * The files of a published tag are never replaced: a rebuilt pack is a new tag, a new list and a new
 * version of the addon. A hub whose installed pack is not the pinned one is offered the pinned one, and
 * keeps answering from the one it has until the new one is in place.
 */
import { PinnedPacksSchema, type PinnedPacks } from '../../shared/dictionary/manifest.js'
import data from './data/pinned-packs.json' with { type: 'json' }

export const PINNED_PACKS: PinnedPacks = PinnedPacksSchema.parse(data)

/**
 * Where the pinned packs are published: each at `<this address>/<file name>`. Any https address that
 * serves the files that way works; the downloader refuses any other scheme, here and in every redirect.
 */
export const PACK_RELEASE_URL = `https://github.com/apocaliss92/addon-language-practice/releases/download/${PINNED_PACKS.release}`
