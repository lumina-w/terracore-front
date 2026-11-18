import { useState } from 'react'
import { cn } from '@/lib/utils'

function initialsFrom(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '??'
  const a = parts[0][0] ?? ''
  const b = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : ''
  return (a + b).toUpperCase()
}

/**
 * Only a same-origin path from the backend (`/media/avatars/...`) or an object url of
 * this page (the photo kept on the device, `useMyAvatar`) is drawn as an image.
 */
function safeSrc(src: string | null | undefined): string | null {
  if (!src) return null
  if (src.startsWith(`blob:${window.location.origin}/`)) return src
  return /^\/media\/[\w./-]+$/.test(src) && !src.includes('..') ? src : null
}

/**
 * A user's profile photo, round, with their initials when there is no photo or it cannot
 * load.
 */
export function UserPhoto({
  src,
  name,
  size = 40,
  tone = 'light',
  className,
}: {
  src?: string | null
  name: string
  /** Side in pixels. */
  size?: number
  tone?: 'light' | 'brand'
  className?: string
}) {
  const [failed, setFailed] = useState<string | null>(null)
  const url = safeSrc(src)
  const showImg = url !== null && failed !== url
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-pill font-bold select-none',
        !showImg && (tone === 'brand' ? 'bg-primary-600 text-white' : 'bg-primary-50 text-primary'),
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.36)) }}
    >
      {showImg ? (
        <img
          src={url}
          alt={`Foto de ${name}`}
          className="size-full object-cover"
          onError={() => setFailed(url)}
        />
      ) : (
        <span aria-hidden="true">{initialsFrom(name)}</span>
      )}
    </span>
  )
}
