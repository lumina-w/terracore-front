import { useCallback, useEffect, useState } from 'react'
import {
  DEVICE_KEY,
  bogotaHour,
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
      const forecast = await fetchForecast(coords)
      if (!cancelled) setSentence(forecast ? weatherSentence(forecast, bogotaHour()) : null)
    })()
    return () => {
      cancelled = true
    }
  }, [address, deviceCoords])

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
