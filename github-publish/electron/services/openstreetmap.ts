const osmCategories = {
  restaurant: 'amenity=restaurant',
  cafe: 'amenity=cafe',
  pharmacy: 'amenity=pharmacy',
  dentist: 'amenity=dentist',
  clinic: 'amenity=clinic',
  supermarket: 'shop=supermarket',
  bakery: 'shop=bakery',
  salon: 'shop=hairdresser',
  'car repair': 'shop=car_repair',
  hotel: 'tourism=hotel',
  gym: 'leisure=fitness_centre',
} as const

const cityCenters = new Map<string, [number, number]>([
  ['pune', [18.5204, 73.8567]],
  ['mumbai', [19.076, 72.8777]],
  ['delhi', [28.6139, 77.209]],
  ['new delhi', [28.6139, 77.209]],
  ['bengaluru', [12.9716, 77.5946]],
  ['bangalore', [12.9716, 77.5946]],
  ['chennai', [13.0827, 80.2707]],
  ['hyderabad', [17.385, 78.4867]],
  ['kolkata', [22.5726, 88.3639]],
  ['ahmedabad', [23.0225, 72.5714]],
  ['jaipur', [26.9124, 75.7873]],
])

export async function searchOpenStreetMap(
  keyword: string,
  location: string,
  limit: number,
  signal: AbortSignal,
  emailOnly = false,
) {
  if (location.length > 100) throw new Error('Enter a shorter city name or a latitude and longitude.')
  const normalized = keyword.toLowerCase().trim()
  const category = Object.prototype.hasOwnProperty.call(osmCategories, normalized) ? normalized
    : normalized === 'pharmacies' ? 'pharmacy'
    : normalized === 'bakeries' ? 'bakery'
    : normalized.replace(/s$/, '')
  const mapping = Object.prototype.hasOwnProperty.call(osmCategories, category)
    ? osmCategories[category as keyof typeof osmCategories]
    : undefined
  if (!mapping) throw new Error(`Choose an OpenStreetMap category: ${Object.keys(osmCategories).join(', ')}.`)
  const [key, value] = mapping.split('=')
  const coords = location.match(/^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/)
  const center = coords ? [Number(coords[1]), Number(coords[2])]
    : cityCenters.get(location.split(',')[0].trim().toLowerCase())
  let area = ''
  let scope = '(area.searchArea)'
  if (center) {
    const [lat, lon] = center
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error('Enter valid latitude and longitude.')
    scope = `(around:3000,${lat},${lon})`
  } else {
    const name = JSON.stringify(location)
    area = `(area["boundary"="administrative"]["name"=${name}];area["boundary"="administrative"]["name:en"=${name}];)->.searchArea;`
  }

  const selector = `nwr["${key}"="${value}"]["name"]`
  const matches = emailOnly
    ? `(${selector}["email"~"@"]${scope};${selector}["contact:email"~"@"]${scope};);`
    : `${selector}${scope};`
  const query = `[out:json][timeout:10];${area}${matches}out tags ${limit};`
  type OsmResult = {
    remark?: string
    elements?: { type: string; id: number; tags?: Record<string, string> }[]
  }
  let result: OsmResult | undefined
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(30000)])
  const endpoints = ['https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter']
  if (center && center[0] >= 6 && center[0] <= 36 && center[1] >= 68 && center[1] <= 98) {
    endpoints.unshift('https://ovp.dresel.systems/api-as/interpreter')
  }
  for (const endpoint of endpoints) {
    signal.throwIfAborted()
    if (timeout.aborted) break
    try {
      const url = new URL(endpoint)
      url.searchParams.set('data', query)
      const response = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'WASender/1.0 OpenStreetMap search' },
        signal: AbortSignal.any([timeout, AbortSignal.timeout(9500)]),
      })
      if (!response.ok) continue
      const data = await response.json() as OsmResult
      if (data && !data.remark && Array.isArray(data.elements)) {
        result = data
        break
      }
    } catch (error) {
      if (signal.aborted) throw error
    }
  }
  if (!result?.elements) throw new Error('OpenStreetMap providers did not return results. Try again later.')
  return result.elements.flatMap(({ type, id, tags }) => tags?.name ? [{
    listingId: `openstreetmap:${type}:${id}`,
    business: tags.name,
    phone: tags['contact:phone'] || tags.phone || '',
    email: tags['contact:email'] || tags.email || '',
    website: tags['contact:website'] || tags.website || '',
    city: tags['addr:city'] || (coords ? '' : location),
    address: tags['addr:full'] || [
      [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' '),
      tags['addr:suburb'], tags['addr:city'], tags['addr:postcode'],
    ].filter(Boolean).join(', '),
    source: 'OpenStreetMap',
  }] : [])
}
