import { useCallback, useEffect, useState } from 'react'
import {
  DEVICE_KEY,
  FORECAST_TTL_MS,
  bogotaHour,
  clockTime,
  fetchForecast,
  geocode,
  weatherSentence,
  type Coordinates,
} from '@/lib/weather'

function savedDeviceCoords(): Coordinates | null {
  try {
    const raw = localStorage.getItem(DEVICE_KEY)
    return raw ? (JSON.parse(raw) as Coordinates) : null
  } catch {
    return null
  }
}

/**
 * The weather sentence of the Panel's welcome. It looks for the farm first
 * (the facility address) and, only when no address gives a place, for the
 * device position the user agreed to share with `askDeviceLocation`.
 *
 * `canAskLocation` is true when there is nothing to show and the browser could
 * still be asked, so the screen offers the button instead of a silent gap.
 */
export function useWeather(address: string) {
  const [sentence, setSentence] = useState<string | null>(null)
  const [canAskLocation, setCanAskLocation] = useState(false)
  const [deviceCoords, setDeviceCoords] = useState<Coordinates | null>(savedDeviceCoords)

  // Bumped every TTL while the Panel is open and when the tab comes back to the
  // front, so the weather follows the day instead of the moment the page opened.
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') setTick((t) => t + 1)
    }
    const id = window.setInterval(refresh, FORECAST_TTL_MS)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('online', refresh)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('online', refresh)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const coords = (address ? await geocode(address) : null) ?? deviceCoords
      if (cancelled) return
      if (!coords) {
        setSentence(null)
        setCanAskLocation(typeof navigator !== 'undefined' && 'geolocation' in navigator)
        return
      }
      setCanAskLocation(false)
      const reading = await fetchForecast(coords)
      if (cancelled) return
      setSentence(
        reading
          ? weatherSentence(
              reading.forecast,
              bogotaHour(),
              reading.stale ? clockTime(reading.at) : undefined,
            )
          : null,
      )
    })()
    return () => {
      cancelled = true
    }
  }, [address, deviceCoords, tick])

  const askDeviceLocation = useCallback(() => {
    navigator.geolocation?.getCurrentPosition(
      (pos) => {
        // Two decimals (about 1 km) is plenty for a forecast and keeps the
        // exact position off the device's storage.
        const coords = {
          latitude: Math.round(pos.coords.latitude * 100) / 100,
          longitude: Math.round(pos.coords.longitude * 100) / 100,
        }
        try {
          localStorage.setItem(DEVICE_KEY, JSON.stringify(coords))
        } catch {
          /* kept for this visit only */
        }
        setDeviceCoords(coords)
      },
      () => setCanAskLocation(false),
      { maximumAge: 60 * 60 * 1000, timeout: 10_000 },
    )
  }, [])

  return { sentence, canAskLocation, askDeviceLocation }
}
