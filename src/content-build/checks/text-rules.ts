/**
 * No real people, brands or places used as facts, and nothing private. The denylist is short and plain on
 * purpose: extend it when a review finds a name; a generic first name (Anna, Marco) is always fine.
 */
import { error, type Finding } from '../findings.js'

const BRANDS = ['coca-cola', 'pepsi', 'nike', 'adidas', 'apple', 'google', 'amazon', 'facebook', 'instagram', 'netflix', 'ikea', 'nutella', 'mcdonald', 'starbucks', 'ferrari', 'fiat', 'volkswagen', 'mercedes', 'bmw', 'samsung', 'microsoft', 'whatsapp', 'youtube', 'tiktok', 'ryanair', 'lufthansa', 'trenitalia']
const PLACES = ['roma', 'rome', 'rom', 'milano', 'milan', 'mailand', 'napoli', 'berlin', 'berlino', 'munchen', 'münchen', 'monaco', 'hamburg', 'amburgo', 'wien', 'vienna', 'zurigo', 'zürich', 'zurich', 'parigi', 'paris', 'london', 'londra', 'madrid', 'italia', 'italien', 'deutschland', 'germania', 'germany', 'italy', 'francia', 'frankreich', 'france', 'spagna', 'europa', 'europe', 'america', 'cina', 'china']
const PEOPLE = ['merkel', 'berlusconi', 'mussolini', 'hitler', 'napoleon', 'einstein', 'goethe', 'dante', 'mozart', 'beethoven', 'trump', 'obama', 'putin', 'messi', 'ronaldo']

const DENY: ReadonlySet<string> = new Set([...BRANDS, ...PLACES, ...PEOPLE])
const PRIVATE = [/@/, /https?:/i, /www\./i, /\b\d{7,}\b/]

function* strings(value: unknown): Generator<string> {
  if (typeof value === 'string') yield value
  else if (Array.isArray(value)) for (const v of value) yield* strings(v)
  else if (typeof value === 'object' && value !== null) for (const v of Object.values(value)) yield* strings(v)
}

export function checkTextRules(file: string, json: unknown): Finding[] {
  const findings: Finding[] = []
  for (const s of strings(json)) {
    for (const word of s.toLowerCase().match(/[\p{L}-]+/gu) ?? []) {
      if (DENY.has(word)) findings.push(error('real-name', file, `"${word}" is a real person, brand or place; use a generic one`, [word]))
    }
    if (PRIVATE.some((rule) => rule.test(s))) findings.push(error('private-data', file, `"${s.slice(0, 40)}" looks like an address, a link or a number`))
  }
  return findings
}
