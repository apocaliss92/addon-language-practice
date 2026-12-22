/** The hub's side of the id maps: they come from the built content, one `id-map.json` per pair the catalog lists. */
import { loadIdMaps, pairsOfCatalog, type IdMapFailure } from '../shared/id-maps.js'
import type { ContentSource } from './routes.js'

export async function loadHubIdMaps(content: ContentSource): Promise<readonly IdMapFailure[]> {
  const catalog = content.read('catalog.json')
  if (catalog === null) return []
  let raw: unknown
  try {
    raw = JSON.parse(catalog.toString('utf8'))
  } catch {
    return [{ pair: 'catalog', message: 'catalog.json is not JSON' }]
  }
  return loadIdMaps(pairsOfCatalog(raw), async (path) => content.read(path)?.toString('utf8') ?? null)
}
