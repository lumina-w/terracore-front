import { normalizeEmail } from '@/lib/email'

/*
 * Signing back in without a connection.
 *
 * A session opened with email and password gets a random device key K. While the
 * session is open K sits next to the tokens (they are just as readable), and a copy of
 * K is kept wrapped with a key derived from the password (PBKDF2). "Cerrar sesión"
 * then seals the current tokens with K and forgets K and the tokens: the device keeps
 * only ciphertext, and the offline data stays for that account (it is not wiped and
 * the refresh token is not revoked, or there would be nothing to come back to).
 *
 * Offline, the same email and password unwrap K (AES-GCM fails on a wrong password),
 * open the tokens and the session continues where it was. Online the login always goes
 * to the server, which replaces the vault. A Google session never gets one: its logout
 * still revokes and wipes. Another account signing in drops the vault.
 *
 * K travels through the session, not the password: the refresh token rotates while the
 * app is in use, and only K is there at logout to seal the latest one.
 */

const VAULT_KEY = 'tc_offline_vault'
const DEVICE_KEY = 'tc_vault_key'
const ITERATIONS = 310_000

interface Vault {
  v: 1
  email: string
  salt: string
  iterations: number
  wrapIv: string
  wrappedKey: string
  sealIv?: string
  sealed?: string
}

export interface SealedSession {
  access: string
  refresh: string
}

const enc = new TextEncoder()
const dec = new TextDecoder()

function toB64(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}

function fromB64(text: string): Uint8Array<ArrayBuffer> {
  const raw = atob(text)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

function random(n: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(n))
}

function readVault(): Vault | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(VAULT_KEY) ?? 'null') as Vault | null
    return parsed?.v === 1 ? parsed : null
  } catch {
    return null
  }
}

function writeVault(vault: Vault): void {
  localStorage.setItem(VAULT_KEY, JSON.stringify(vault))
}

async function passwordKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, [
    'deriveKey',
  ])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

function aesKey(raw: Uint8Array<ArrayBuffer>) {
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

async function wrap(email: string, password: string, deviceKey: Uint8Array<ArrayBuffer>) {
  const salt = random(16)
  const wrapIv = random(12)
  const key = await passwordKey(password, salt, ITERATIONS)
  const wrapped = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: wrapIv, additionalData: enc.encode(email) },
    key,
    deviceKey,
  )
  return {
    salt: toB64(salt),
    iterations: ITERATIONS,
    wrapIv: toB64(wrapIv),
    wrappedKey: toB64(new Uint8Array(wrapped)),
  }
}

function hasCrypto(): boolean {
  return typeof crypto !== 'undefined' && !!crypto.subtle
}

/** After a password login: a new vault for this account, replacing any other. */
export async function createVault(email: string, password: string): Promise<void> {
  dropVault()
  if (!hasCrypto()) return
  const normalized = normalizeEmail(email)
  const deviceKey = random(32)
  writeVault({ v: 1, email: normalized, ...(await wrap(normalized, password, deviceKey)) })
  localStorage.setItem(DEVICE_KEY, toB64(deviceKey))
}

/** After a password change in the open session: the vault opens with the new one. */
export async function rewrapVault(password: string): Promise<void> {
  const vault = readVault()
  const deviceKey = localStorage.getItem(DEVICE_KEY)
  if (!vault || !deviceKey || !hasCrypto()) return
  writeVault({ ...vault, ...(await wrap(vault.email, password, fromB64(deviceKey))) })
}

/** True while the open session can be sealed (it was opened with a password). */
export function canSealSession(): boolean {
  return !!localStorage.getItem(DEVICE_KEY) && !!readVault()
}

/**
 * Seals the current tokens and forgets the device key. Returns false (and changes
 * nothing) when this session has no vault, so the caller signs out the usual way.
 */
export async function sealSession(session: SealedSession): Promise<boolean> {
  const vault = readVault()
  const deviceKey = localStorage.getItem(DEVICE_KEY)
  if (!vault || !deviceKey || !hasCrypto()) return false
  try {
    const sealIv = random(12)
    const sealed = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: sealIv, additionalData: enc.encode(vault.email) },
      await aesKey(fromB64(deviceKey)),
      enc.encode(JSON.stringify(session)),
    )
    writeVault({ ...vault, sealIv: toB64(sealIv), sealed: toB64(new Uint8Array(sealed)) })
    localStorage.removeItem(DEVICE_KEY)
    return true
  } catch {
    return false
  }
}

export type UnlockResult =
  { ok: true; session: SealedSession } | { ok: false; reason: 'none' | 'wrong' }

/**
 * Opens the sealed session of `email` with its password. `none`: this device holds no
 * sealed session for that email. `wrong`: the password does not open it.
 */
export async function unlockSession(email: string, password: string): Promise<UnlockResult> {
  const vault = readVault()
  const normalized = normalizeEmail(email)
  if (!vault || vault.email !== normalized || !vault.sealed || !vault.sealIv || !hasCrypto()) {
    return { ok: false, reason: 'none' }
  }
  const ad = enc.encode(vault.email)
  let deviceKey: Uint8Array<ArrayBuffer>
  try {
    const key = await passwordKey(password, fromB64(vault.salt), vault.iterations)
    deviceKey = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: fromB64(vault.wrapIv), additionalData: ad },
        key,
        fromB64(vault.wrappedKey),
      ),
    )
  } catch {
    return { ok: false, reason: 'wrong' }
  }
  try {
    const opened = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromB64(vault.sealIv), additionalData: ad },
      await aesKey(deviceKey),
      fromB64(vault.sealed),
    )
    const session = JSON.parse(dec.decode(opened)) as SealedSession
    if (typeof session.access !== 'string' || typeof session.refresh !== 'string') {
      return { ok: false, reason: 'none' }
    }
    const { sealIv: _iv, sealed: _sealed, ...open } = vault
    writeVault(open)
    localStorage.setItem(DEVICE_KEY, toB64(deviceKey))
    return { ok: true, session }
  } catch {
    return { ok: false, reason: 'none' }
  }
}

/** Forgets the vault: a Google login, another account, or a session the server ended. */
export function dropVault(): void {
  localStorage.removeItem(VAULT_KEY)
  localStorage.removeItem(DEVICE_KEY)
}
