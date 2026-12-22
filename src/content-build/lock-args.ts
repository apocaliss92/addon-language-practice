/**
 * The arguments of `npm run content:lock`, named so their order does not matter:
 *
 *   --pair en-it                      the pair (required)
 *   --first                           write the first lock of a pair that has none (refused when one exists)
 *   --remove <id>=<reason>            take a published id away, with the reason (repeatable)
 *   --rename <old-id>=<new-id>        an item whose lemma was respelled keeps its progress (repeatable)
 *
 * `--key value` and `--key=value` both work.
 */
export interface LockArgs {
  readonly pair: string | null
  readonly first: boolean
  readonly removals: Readonly<Record<string, string>>
  readonly renames: Readonly<Record<string, string>>
  readonly errors: readonly string[]
}

export const LOCK_USAGE = 'usage: npm run content:lock -- --pair <pair> [--first] [--remove <id>=<reason>]... [--rename <old-id>=<new-id>]...'

export function parseLockArgs(argv: readonly string[]): LockArgs {
  let pair: string | null = null
  let first = false
  const removals: Record<string, string> = {}
  const renames: Record<string, string> = {}
  const errors: string[] = []
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? ''
    if (!arg.startsWith('--')) {
      errors.push(`"${arg}" is not an argument; name it, as --pair <pair>`)
      continue
    }
    const eq = arg.indexOf('=')
    const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq)
    if (name === 'first') {
      first = true
      continue
    }
    if (name !== 'pair' && name !== 'remove' && name !== 'rename') {
      errors.push(`unknown argument --${name}`)
      continue
    }
    const value = eq === -1 ? argv[++i] : arg.slice(eq + 1)
    if (value === undefined || value === '') {
      errors.push(`--${name} needs a value`)
      continue
    }
    if (name === 'pair') pair = value
    else {
      const at = value.indexOf('=')
      const key = at === -1 ? '' : value.slice(0, at)
      const rest = at === -1 ? '' : value.slice(at + 1)
      if (key === '' || rest === '') errors.push(`--${name} ${value}: write it as <id>=<${name === 'remove' ? 'reason' : 'new-id'}>`)
      else if (name === 'remove') removals[key] = rest
      else renames[key] = rest
    }
  }
  if (pair === null) errors.push('--pair is required')
  return { pair, first, removals, renames, errors }
}
