import { FileText, LifeBuoy, ShieldCheck } from 'lucide-react'
import React from 'react'

import { AutoHeight } from '@/components/ui/auto-height'
import { TextAction } from '@/components/ui/text-action'
import { LoginBackdrop } from '@/features/auth/login-backdrop'
import { LoginMosaic } from '@/features/auth/login-mosaic'

// The support page of the landing (terracore-page).
const SUPPORT_URL = 'https://www.terracoreapp.co/soporte/'

/**
 * The one frame of every sign-in screen (login, sign-up, forgot, reset and temporary
 * password): the photo mosaic on desktop, the brand header on a phone, and the form in a
 * glass card over the animated green backdrop, with the legal links at the bottom.
 */
export function AuthLayout({
  children,
  overlay,
}: {
  children: React.ReactNode
  /** A dialog over the card (the unsynced changes of another account). */
  overlay?: React.ReactNode
}) {
  return (
    <div className="min-h-screen flex flex-col bg-black lg:grid lg:grid-cols-[minmax(0,60fr)_minmax(0,40fr)]">
      <LoginMosaic />

      {/* Brand header: mobile only, the mosaic replaces it on desktop */}
      <section className="relative mx-2.5 mt-2.5 flex flex-col justify-between gap-12 overflow-hidden rounded-2xl bg-[radial-gradient(140%_70%_at_10%_60%,var(--color-primary)_0%,var(--color-sidebar)_70%)] px-6 pt-8 pb-7 text-white lg:hidden">
        <header className="relative flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-[11px] bg-white">
            <img src="/logo.png" alt="TerraCore" className="size-[30px]" />
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-lg font-bold tracking-[-0.01em]">TerraCore</span>
            <span className="text-2xs font-semibold uppercase tracking-[0.12em] text-accent">
              Campo inteligente
            </span>
          </div>
        </header>

        <p className="relative -mt-8 max-w-[520px] text-balance text-[32px] font-bold leading-[1.08] tracking-[-0.03em]">
          Gestión inteligente para tu finca.
        </p>
      </section>

      {/* Form panel: floating glass card over the animated green backdrop */}
      <section className="relative isolate m-2.5 flex flex-1 flex-col overflow-hidden rounded-2xl px-4 py-7 sm:px-6 lg:ml-0 lg:px-8 lg:py-12">
        <LoginBackdrop />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 grid grid-cols-2 grid-rows-2 gap-2.5 bg-black lg:hidden"
        >
          {['tile-1', 'tile-2', 'tile-3', 'tile-4'].map((tile) => (
            <img
              key={tile}
              src={`/login/${tile}.webp`}
              alt=""
              className="size-full rounded-2xl object-cover opacity-50 [filter:grayscale(1)_contrast(1.05)_brightness(.88)]"
            />
          ))}
          <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-black/40 to-black/55" />
        </div>
        {overlay}
        <div className="relative z-10 flex flex-1 items-center justify-center">
          <div className="relative w-full max-w-[468px]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-8 rounded-[48px] bg-[radial-gradient(closest-side,rgba(217,119,6,0.35),transparent)] blur-2xl"
            />
            <div className="relative rounded-[28px] bg-[linear-gradient(140deg,rgba(255,255,255,0.75),rgba(217,119,6,0.6)_40%,rgba(255,255,255,0.12)_70%,rgba(255,255,255,0.5))] p-px shadow-[0_30px_80px_-20px_rgba(0,0,0,0.6)]">
              <div className="relative overflow-hidden rounded-[27px] bg-background/90 p-6 text-foreground backdrop-blur-2xl sm:p-9">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-[linear-gradient(90deg,var(--color-primary),var(--color-accent),var(--color-primary))]"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-28 left-1/2 size-64 -translate-x-1/2 rounded-full bg-accent/15 blur-3xl"
                />
                <AutoHeight className="relative">{children}</AutoHeight>
              </div>
            </div>
          </div>
        </div>

        <footer className="relative z-10 mt-8 flex flex-col items-center gap-3 text-xs text-white/70 sm:flex-row sm:justify-between">
          <span>© 2026 TerraCore</span>
          <div className="flex gap-[18px]">
            <TextAction
              href="https://terracoreapp.co/privacidad/"
              tone="inverse"
              size="xs"
              icon={<ShieldCheck size={12} />}
            >
              Privacidad
            </TextAction>
            <TextAction
              href="https://terracoreapp.co/terminos/"
              tone="inverse"
              size="xs"
              icon={<FileText size={12} />}
            >
              Términos
            </TextAction>
            <TextAction href={SUPPORT_URL} tone="inverse" size="xs" icon={<LifeBuoy size={12} />}>
              Soporte
            </TextAction>
          </div>
        </footer>
      </section>
    </div>
  )
}
