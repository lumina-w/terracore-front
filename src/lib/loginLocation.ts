export type LoginLocation = {
  latitude: number
  longitude: number
  accuracyMeters: number | null
}

const BASE_URL = import.meta.env.VITE_API_URL as string

/** Gets an approximate position only after the person explicitly opted in. */
export function requestLoginLocation(): Promise<LoginLocation | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null)
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          // Two decimals keep the analysis useful without retaining an exact position.
          latitude: Math.round(position.coords.latitude * 100) / 100,
          longitude: Math.round(position.coords.longitude * 100) / 100,
          accuracyMeters: Number.isFinite(position.coords.accuracy)
            ? Math.round(position.coords.accuracy)
            : null,
        }),
      () => resolve(null),
      { enableHighAccuracy: false, maximumAge: 0, timeout: 10_000 },
    )
  })
}

export async function saveLoginLocation(access: string, location: LoginLocation): Promise<void> {
  await fetch(`${BASE_URL}/auth/login-locations/`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      latitude: location.latitude,
      longitude: location.longitude,
      accuracy_meters: location.accuracyMeters,
    }),
  })
}
