import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  clearWeatherCache,
  fetchForecast,
  geocode,
  greeting,
  OFFLINE_MAX_AGE_MS,
  placeCandidates,
  rainOutlook,
  weatherSentence,
  type Forecast,
} from '@/lib/weather'

const json = (body: unknown, ok = true) =>
  Promise.resolve({ ok, json: () => Promise.resolve(body) } as Response)

function day(rain: Record<number, number>, temperature = 23.6, weatherCode = 2): Forecast {
  const hours = Array.from({ length: 24 }, (_, h) => `2026-11-12T${String(h).padStart(2, '0')}:00`)
  return { temperature, weatherCode, hours, rainChance: hours.map((_, h) => rain[h] ?? 10) }
}

beforeEach(() => {
  localStorage.clear()
})

describe('greeting', () => {
  it('follows the time of day', () => {
    expect(greeting(6)).toBe('Buenos días')
    expect(greeting(12)).toBe('Buenas tardes')
    expect(greeting(19)).toBe('Buenas noches')
    expect(greeting(2)).toBe('Buenas noches')
  })
})

describe('weatherSentence', () => {
  it('says the temperature, the sky and where rain is likely later today', () => {
    expect(weatherSentence(day({ 15: 70, 16: 60 }), 9)).toBe(
      'El clima está a 24 °C, parcialmente nublado. Posiblemente llueva en la tarde.',
    )
  })

  it('joins several periods and ignores the hours already gone', () => {
    expect(rainOutlook(day({ 7: 90, 14: 80, 20: 55 }), 10)).toBe('en la tarde y en la noche')
  })

  it('says nothing about rain below the threshold', () => {
    expect(weatherSentence(day({ 15: 40 }, 18, 0), 9)).toBe('El clima está a 18 °C, despejado.')
  })

  it('tells an old forecast in the past, with its time', () => {
    expect(weatherSentence(day({ 15: 70 }), 9, '9:10 a. m.')).toBe(
      'El clima a las 9:10 a. m. estaba a 24 °C, parcialmente nublado. Posiblemente llueva en la tarde.',
    )
  })

  it('does not forecast rain while it is already raining', () => {
    expect(weatherSentence(day({ 15: 90 }, 17, 61), 9)).toBe(
      'El clima está a 17 °C y está lloviendo.',
    )
  })
})

describe('placeCandidates', () => {
  it('tries the town before the department and drops numbers and the country', () => {
    expect(placeCandidates('Vereda El Rosal, Km 5, Rionegro, Antioquia, Colombia')).toEqual([
      'Rionegro',
      'Antioquia',
      'Vereda El Rosal',
    ])
  })
})

describe('geocode', () => {
  it('returns the first part the geocoder knows and remembers it', async () => {
    const fetcher = vi.fn((url: string) =>
      url.includes('name=Rionegro')
        ? json({ results: [{ latitude: 6.15, longitude: -75.37 }] })
        : json({}),
    )
    expect(await geocode('Calle 1 # 2-3, Rionegro, Antioquia', fetcher)).toEqual({
      latitude: 6.15,
      longitude: -75.37,
    })
    await geocode('Calle 1 # 2-3, Rionegro, Antioquia', fetcher)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0][0]).toContain('countryCode=CO')
  })

  it('answers null when nothing matches or the network fails', async () => {
    expect(await geocode('Lugar Inexistente', () => json({}))).toBeNull()
    expect(await geocode('Otro Lugar', () => Promise.reject(new TypeError('offline')))).toBeNull()
  })
})

describe('fetchForecast', () => {
  const coords = { latitude: 6.15, longitude: -75.37 }
  const body = {
    current: { temperature_2m: 21.2, weather_code: 3 },
    hourly: { time: ['2026-11-12T15:00'], precipitation_probability: [80] },
  }

  it('reuses a fresh forecast without asking again', async () => {
    const fetcher = vi.fn(() => json(body))
    const first = await fetchForecast(coords, fetcher, 1_000)
    expect(first).toMatchObject({ at: 1_000, stale: false })
    expect(first?.forecast.temperature).toBe(21.2)
    await fetchForecast(coords, fetcher, 2_000)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('offline, shows the last forecast as old, and none once it is too old', async () => {
    await fetchForecast(coords, () => json(body), 0)
    const offline = () => Promise.reject(new TypeError('offline'))
    const recent = await fetchForecast(coords, offline, OFFLINE_MAX_AGE_MS)
    expect(recent).toMatchObject({ at: 0, stale: true })
    expect(await fetchForecast(coords, offline, OFFLINE_MAX_AGE_MS + 1)).toBeNull()
  })

  it('is forgotten on logout', async () => {
    await fetchForecast(coords, () => json(body), 1_000)
    clearWeatherCache()
    expect(await fetchForecast(coords, () => Promise.reject(new TypeError()), 2_000)).toBeNull()
  })
})
