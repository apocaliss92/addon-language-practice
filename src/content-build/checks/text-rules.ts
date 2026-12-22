/**
 * No real people and no brand named as a fact, and nothing private. Countries, cities and nationalities are
 * ordinary content ("Ich komme aus Deutschland") and are NOT checked. Only unambiguous names are listed, and
 * only a capitalised whole word matches: `apple` the fruit and `Monaco` the city never do. A brand is a
 * warning (a person can judge the sentence); a person and private data are errors.
 */
import { error, warning, type Finding } from '../findings.js'

/** Lower-case names that cannot be anything else when written with a capital. */
const BRANDS: ReadonlySet<string> = new Set([
  'coca-cola', 'pepsi', 'adidas', 'google', 'facebook', 'instagram', 'netflix', 'ikea', 'nutella', "mcdonald's", 'starbucks', 'volkswagen', 'samsung',
  'microsoft', 'whatsapp', 'youtube', 'tiktok', 'ryanair', 'lufthansa', 'trenitalia', 'bmw',
])
const PEOPLE: ReadonlySet<string> = new Set(['merkel', 'berlusconi', 'mussolini', 'hitler', 'napoleon', 'einstein', 'goethe', 'mozart', 'beethoven', 'trump', 'obama', 'putin', 'messi', 'ronaldo'])
const PRIVATE = [/@/, /https?:/i, /www\./i, /\b\d{7,}\b/]

function* strings(value: unknown): Generator<string> {
  if (typeof value === 'string') yield value
  else if (Array.isArray(value)) for (const v of value) yield* strings(v)
  else if (typeof value === 'object' && value !== null) for (const v of Object.values(value)) yield* strings(v)
}

const isCapitalised = (word: string): boolean => word.charAt(0) !== word.charAt(0).toLowerCase()

export function checkTextRules(file: string, json: unknown): Finding[] {
  const findings: Finding[] = []
  for (const s of strings(json)) {
    for (const word of s.match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu) ?? []) {
      if (!isCapitalised(word)) continue
      const key = word.toLowerCase()
      if (BRANDS.has(key)) findings.push(warning('real-brand', file, `"${word}" is a brand; use a generic product unless the brand is the point`, [word]))
      else if (PEOPLE.has(key)) findings.push(error('real-name', file, `"${word}" is a real person; use a generic name`, [word]))
    }
    if (PRIVATE.some((rule) => rule.test(s))) findings.push(error('private-data', file, `"${s.slice(0, 40)}" looks like an address, a link or a number`))
  }
  return findings
}
