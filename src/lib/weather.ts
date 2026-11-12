/**
 * Weather for the Panel's welcome line, from Open-Meteo (open-meteo.com): free,
 * no key, and both hosts are in the CSP's `connect-src` of the backend's nginx.
 *
 * Only a place name leaves the device (to the geocoder) and then its
 * coordinates (to the forecast), never who is asking. The place comes from the
 * facility address, a free-text field, so it is searched by its comma-separated
 * parts until one is found. Every failure answers `null`: the weather is a
 * courtesy and the greeting is shown without it.
 */

const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search'
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'
const TIMEZONE = 'America/Bogota'

/** A forecast is reused for this long, so reopening the Panel makes no request. */
export const FORECAST_TTL_MS = 30 * 60 * 1000
/**
 * Offline, the last forecast is shown, with its time, up to this age. Past it
 * the greeting goes without weather rather than pass old weather as today's.
 */
export const OFFLINE_MAX_AGE_MS = 3 * 60 * 60 * 1000
/** An hour at or above this chance of rain counts as "posiblemente llueva". */
export const RAIN_CHANCE = 50

const GEO_KEY = 'tc_weather_geo'
const FORECAST_KEY = 'tc_weather_forecast'
/** Where `useWeather` keeps the device position the user agreed to share. */
export const DEVICE_KEY = 'tc_weather_device'

/**
 * Forgets the places, positions and forecasts of this session. Runs on logout:
 * the farm's location belongs to the account, not to the device.
 */
export function clearWeatherCache(): void {
  for (const key of [GEO_KEY, FORECAST_KEY, DEVICE_KEY]) {
    try {
      localStorage.removeItem(key)
    } catch {
      /* storage blocked: nothing was saved either */
    }
  }
}

export interface Coordinates {
  latitude: number
  longitude: number
}

export interface Forecast {
  temperature: number
  weatherCode: number
  /** ISO local times (`2026-11-12T15:00`), one per hour of today. */
  hours: string[]
  rainChance: (number | null)[]
}

/** A forecast and when it was fetched; `stale` once it is older than the TTL. */
export interface ForecastReading {
  forecast: Forecast
  at: number
  stale: boolean
}

type Fetcher = (url: string) => Promise<Response>

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage full or blocked: the next visit asks again */
  }
}

/**
 * The parts of a free-text address worth sending to the geocoder, the most
 * likely town first: "Vereda El Rosal, Rionegro, Antioquia" tries Antioquia
 * last. Parts with digits (street numbers) and the country are left out.
 */
export function placeCandidates(address: string): string[] {
  const parts = address
    .split(/[,;\n-]/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 3 && !/\d/.test(p) && p.toLowerCase() !== 'colombia')
  if (parts.length <= 1) return parts
  // Town names usually sit right before the department: "..., Rionegro, Antioquia".
  const town = parts[parts.length - 2]
  return [town, parts[parts.length - 1], ...parts.slice(0, -2).reverse()]
}

export async function geocode(
  address: string,
  fetcher: Fetcher = fetch,
): Promise<Coordinates | null> {
  const key = address.trim().toLowerCase()
  if (!key) return null
  const saved = readJson<Record<string, Coordinates | null>>(GEO_KEY) ?? {}
  if (key in saved) return saved[key]
  for (const name of placeCandidates(address)) {
    try {
      const params = new URLSearchParams({ name, count: '1', language: 'es', countryCode: 'CO' })
      const res = await fetcher(`${GEOCODING_URL}?${params}`)
      if (!res.ok) return null
      const body = (await res.json()) as { results?: Coordinates[] }
      const hit = body.results?.[0]
      if (hit) {
        const coords = { latitude: hit.latitude, longitude: hit.longitude }
        writeJson(GEO_KEY, { ...saved, [key]: coords })
        return coords
      }
    } catch {
      return null
    }
  }
  // Remember a miss too, so an address no geocoder knows is not retried on every visit.
  writeJson(GEO_KEY, { ...saved, [key]: null })
  return null
}

export async function fetchForecast(
  coords: Coordinates,
  fetcher: Fetcher = fetch,
  now: number = Date.now(),
): Promise<ForecastReading | null> {
  const place = `${coords.latitude.toFixed(2)},${coords.longitude.toFixed(2)}`
  const saved = readJson<{ place: string; at: number; forecast: Forecast }>(FORECAST_KEY)
  const mine = saved && saved.place === place ? saved : null
  if (mine && now - mine.at < FORECAST_TTL_MS) {
    return { forecast: mine.forecast, at: mine.at, stale: false }
  }
  // No network: the last forecast of the same place, while it is recent enough.
  const fallback = (): ForecastReading | null =>
    mine && now - mine.at <= OFFLINE_MAX_AGE_MS
      ? { forecast: mine.forecast, at: mine.at, stale: true }
      : null
  try {
    const params = new URLSearchParams({
      latitude: String(coords.latitude),
      longitude: String(coords.longitude),
      current: 'temperature_2m,weather_code',
      hourly: 'precipitation_probability',
      timezone: TIMEZONE,
      forecast_days: '1',
    })
    const res = await fetcher(`${FORECAST_URL}?${params}`)
    if (!res.ok) return fallback()
    const body = (await res.json()) as {
      current?: { temperature_2m?: number; weather_code?: number }
      hourly?: { time?: string[]; precipitation_probability?: (number | null)[] }
    }
    if (typeof body.current?.temperature_2m !== 'number') return null
    const forecast: Forecast = {
      temperature: body.current.temperature_2m,
      weatherCode: body.current.weather_code ?? 0,
      hours: body.hourly?.time ?? [],
      rainChance: body.hourly?.precipitation_probability ?? [],
    }
    writeJson(FORECAST_KEY, { place, at: now, forecast })
    return { forecast, at: now, stale: false }
  } catch {
    return fallback()
  }
}

/** "Buenos días" until noon, "Buenas tardes" until 18:00, then "Buenas noches". */
export function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Buenos días'
  if (hour >= 12 && hour < 18) return 'Buenas tardes'
  return 'Buenas noches'
}

/** WMO weather codes, as Open-Meteo documents them, in plain words. */
export function skyLabel(code: number): string {
  if (code === 0) return 'despejado'
  if (code <= 2) return 'parcialmente nublado'
  if (code === 3) return 'nublado'
  if (code === 45 || code === 48) return 'con niebla'
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'lloviendo'
  if (code >= 95) return 'con tormenta'
  return 'variable'
}

const PERIODS = [
  { label: 'en la mañana', from: 5, to: 12 },
  { label: 'en la tarde', from: 12, to: 18 },
  { label: 'en la noche', from: 18, to: 24 },
]

/** Where in what is left of today rain is likely, e.g. "en la tarde y en la noche". */
export function rainOutlook(forecast: Forecast, hourNow: number): string | null {
  const wet = new Set<string>()
  forecast.hours.forEach((time, i) => {
    const hour = Number(time.slice(11, 13))
    const chance = forecast.rainChance[i]
    if (Number.isNaN(hour) || hour < hourNow || chance == null || chance < RAIN_CHANCE) return
    const period = PERIODS.find((p) => hour >= p.from && hour < p.to)
    if (period) wet.add(period.label)
  })
  const labels = PERIODS.map((p) => p.label).filter((l) => wet.has(l))
  if (labels.length === 0) return null
  return labels.length === 1
    ? labels[0]
    : `${labels.slice(0, -1).join(', ')} y ${labels[labels.length - 1]}`
}

/** "El clima está a 24 °C, parcialmente nublado. Posiblemente llueva en la tarde." */
/**
 * With `asOf` (the time of an old forecast shown offline) it is told in the
 * past: "El clima a las 3:10 p. m. estaba a 24 °C, parcialmente nublado."
 */
export function weatherSentence(forecast: Forecast, hourNow: number, asOf?: string): string {
  const sky = skyLabel(forecast.weatherCode)
  const skyText =
    sky === 'variable'
      ? ''
      : sky === 'lloviendo'
        ? asOf
          ? ' y estaba lloviendo'
          : ' y está lloviendo'
        : `, ${sky}`
  const temp = `${Math.round(forecast.temperature)} °C`
  const base = asOf
    ? `El clima a las ${asOf} estaba a ${temp}${skyText}.`
    : `El clima está a ${temp}${skyText}.`
  const rain = sky === 'lloviendo' ? null : rainOutlook(forecast, hourNow)
  return rain ? `${base} Posiblemente llueva ${rain}.` : base
}

/** "3:10 p. m.": the time of a forecast, in Bogotá. */
export function clockTime(at: number): string {
  return new Intl.DateTimeFormat('es-CO', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: TIMEZONE,
  }).format(new Date(at))
}

/** The current hour in Bogotá, the time the forecast hours are written in. */
export function bogotaHour(date: Date = new Date()): number {
  const hour = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    hourCycle: 'h23',
    timeZone: TIMEZONE,
  }).format(date)
  return Number(hour)
}
