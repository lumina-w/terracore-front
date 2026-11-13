import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'

function useLiveClock() {
  const fmt = () => {
    const n = new Date()
    return `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`
  }
  const [time, setTime] = useState(fmt)
  useEffect(() => {
    const id = setInterval(() => setTime(fmt()), 30000)
    return () => clearInterval(id)
  }, [])
  return time
}

function MosaicTile({
  src,
  caption,
  className,
}: {
  src: string
  caption: string
  className: string
}) {
  return (
    <div
      className={`relative rounded-2xl overflow-hidden bg-[#1a1a1a] border border-white/[0.04] ${className}`}
    >
      <img
        src={src}
        alt=""
        loading="lazy"
        className="absolute inset-0 w-full h-full object-cover [filter:grayscale(1)_contrast(1.05)_brightness(.88)] hover:[filter:grayscale(.4)_contrast(1.05)_brightness(.95)] hover:scale-[1.03] transition-all duration-[1200ms]"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/55 pointer-events-none" />
      <span className="absolute left-3.5 bottom-3 z-10 font-mono text-[10.5px] tracking-[0.04em] text-white/85">
        <span className="text-accent-400">▢ </span>
        {caption}
      </span>
    </div>
  )
}

function StatBadge({
  label,
  value,
  sub,
  position,
  delay = '0s',
}: {
  label: string
  value: ReactNode
  sub: string
  position: string
  delay?: string
}) {
  return (
    <div
      className={`absolute ${position} bg-black/[0.78] border border-white/10 backdrop-blur-[10px] rounded-xl px-3.5 py-3 text-background z-[3] shadow-[0_16px_40px_rgba(0,0,0,0.5)] animate-tc-float`}
      style={{ animationDelay: delay }}
    >
      <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.16em] text-accent-400 uppercase mb-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-accent shadow-[0_0_0_4px_rgba(217,119,6,0.18)] flex-shrink-0" />
        {label}
      </div>
      <div className="font-sans font-bold text-[24px] tracking-[-0.02em] leading-none">{value}</div>
      <div className="text-background/62 text-[11.5px] mt-1">{sub}</div>
    </div>
  )
}

const TILES = [
  {
    src: 'https://images.unsplash.com/photo-1596733430284-f7437764b1a9?q=80&w=1470&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D',
    caption: 'ganadería bovina · colombia',
    className: 'col-start-1 row-start-1 row-end-3',
  },
  {
    src: 'https://images.unsplash.com/photo-1606677661991-446cea8ee182?q=80&w=687&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D',
    caption: 'ganado de carne · antioquia',
    className: 'col-start-2 row-start-1',
  },
  {
    src: 'https://images.unsplash.com/photo-1777875095420-c7724bfce2a5?q=80&w=687&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D',
    caption: 'cultivo de plátano · urabá',
    className: 'col-start-3 row-start-1 row-end-3',
  },
  {
    src: 'https://images.unsplash.com/photo-1694105073180-9e7dc1a83fbe?q=80&w=1476&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D',
    caption: 'almacenamiento · insumos agrícolas',
    className: 'col-start-2 row-start-2',
  },
  {
    src: 'https://plus.unsplash.com/premium_photo-1754337748729-c4af037b9152?q=80&w=1374&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D',
    caption: 'vista aérea · colombia agropecuaria',
    className: 'col-start-2 col-end-4 row-start-3',
  },
]

/** Desktop-only photo mosaic with Colombian farm-sector stats, shown beside the auth form. */
export function LoginMosaic() {
  const clock = useLiveClock()

  return (
    <aside
      className="hidden lg:block relative bg-black overflow-hidden"
      aria-label="Galería de campo"
    >
      <div className="absolute top-[30px] left-[30px] z-[4] flex flex-col items-start gap-3">
        <div className="inline-flex items-center gap-3 bg-black/55 border border-white/10 pl-1.5 pr-4 py-1.5 rounded-2xl backdrop-blur-sm text-background">
          <div className="flex size-10 items-center justify-center rounded-xl bg-white">
            <img src="/logo.png" alt="TerraCore" className="size-[30px]" />
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-md font-bold tracking-[-0.01em]">TerraCore</span>
            <span className="text-2xs font-semibold uppercase tracking-[0.12em] text-accent-400">
              Campo inteligente
            </span>
          </div>
        </div>
        <div className="inline-flex items-center gap-2.5 font-mono text-[10.5px] tracking-[0.22em] text-background uppercase bg-black/55 border border-white/10 px-3 py-2 rounded-full backdrop-blur-sm">
          <span className="w-1.5 h-1.5 rounded-full bg-accent flex-shrink-0" />
          Vista en vivo · {clock}
        </div>
      </div>

      <div className="absolute inset-0 grid grid-cols-[1.2fr_.9fr_1fr] grid-rows-[1.1fr_.9fr_1.1fr] gap-2.5 p-2.5">
        {TILES.map((tile) => (
          <MosaicTile key={tile.caption} {...tile} />
        ))}
      </div>

      <StatBadge
        position="top-[46px] right-[46px] min-w-[200px]"
        delay="0s"
        label="sector agropecuario · colombia"
        value={
          <>
            8.4
            <span className="text-[13px] text-background/62 font-normal"> % del PIB</span>
          </>
        }
        sub="crecimiento 2024 · DANE"
      />
      <StatBadge
        position="bottom-[215px] left-8 min-w-[210px]"
        delay="1.2s"
        label="hato bovino · colombia"
        value="+29.6M"
        sub="cabezas de ganado · ICA 2023"
      />
      <StatBadge
        position="bottom-[34px] right-[34px] min-w-[230px]"
        label="producción láctea · colombia"
        value={
          <>
            7.300
            <span className="text-[13px] text-background/62 font-normal">M L</span>
          </>
        }
        sub="litros anuales · Fedegán"
      />

      <div className="absolute left-[30px] bottom-[120px] z-[4] max-w-[340px] font-sans italic font-normal text-[22px] leading-[1.3] text-background">
        Gestión inteligente para tu finca.
        <span className="block mt-2.5 font-mono text-[10.5px] tracking-[0.16em] text-background/55 not-italic uppercase">
          Plataforma de gestión agropecuaria
        </span>
      </div>
    </aside>
  )
}
