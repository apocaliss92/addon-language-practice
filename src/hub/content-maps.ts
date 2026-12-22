/** The hub's side of the id maps: they come from the built content, one `id-map.json` per pair the catalog lists. */
import { loadIdMaps, readCatalogPairs, type IdMapLoad } from '../shared/id-maps.js'
import type { ContentSource } from './routes.js'

/** Why the catalog itself cannot be used is a failure under the name `catalog`: with no pairs, nothing else can be loaded. */
export async function loadHubIdMaps(content: ContentSource): Promise<IdMapLoad> {
  const catalog = content.read('catalog.json')
  if (catalog === null) return { failures: [{ pair: 'catalog', message: 'catalog.json is missing: the content is not built' }], absent: [] }
  let raw: unknown
  try {
    raw = JSON.parse(catalog.toString('utf8'))
  } catch {
    return { failures: [{ pair: 'catalog', message: 'catalog.json is not JSON' }], absent: [] }
  }
  const { pairs, failure } = readCatalogPairs(raw)
  if (failure !== null) return { failures: [{ pair: 'catalog', message: failure }], absent: [] }
  return loadIdMaps(pairs, async (path) => content.read(path)?.toString('utf8') ?? null)
}
