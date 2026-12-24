import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Where `npm run build:app` writes the bundles, relative to the package root: these are the entry's asset paths. */
export const PLUGIN_NATIVE_ASSET = 'dist/rn-app/index.native.js'
export const PLUGIN_WEB_ASSET = 'dist/rn-app/index.web.js'

/**
 * The cache key of the built app: the package version plus a hash of both bundles, so a rebuild of the
 * same package version still reaches a phone that cached the old one. `null` when the bundles are not
 * built (a fresh checkout): the app is then not declared, rather than declared and failing to download.
 */
export function readPluginVersion(packageDir: string): string | null {
  const native = join(packageDir, PLUGIN_NATIVE_ASSET)
  const web = join(packageDir, PLUGIN_WEB_ASSET)
  if (!existsSync(native) || !existsSync(web)) return null
  const pkg: unknown = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'))
  const version =
    typeof pkg === 'object' && pkg !== null && 'version' in pkg && typeof pkg.version === 'string'
      ? pkg.version
      : '0'
  const hash = createHash('sha256').update(readFileSync(native)).update(readFileSync(web)).digest('hex').slice(0, 12)
  return `${version}+${hash}`
}

/**
 * The hub server this addon needs, as its manifest says it (`dominevo.requires.server` of `package.json`: the one
 * place the code takes the number from). Named when the hub cannot raise a reminder. `null` when the manifest has none.
 */
export function readRequiredServer(packageDir: string): string | null {
  let pkg: unknown
  try {
    pkg = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'))
  } catch {
    return null
  }
  const dominevo = typeof pkg === 'object' && pkg !== null && 'dominevo' in pkg ? pkg.dominevo : null
  const requires = typeof dominevo === 'object' && dominevo !== null && 'requires' in dominevo ? dominevo.requires : null
  const server = typeof requires === 'object' && requires !== null && 'server' in requires ? requires.server : null
  return typeof server === 'string' ? server : null
}
