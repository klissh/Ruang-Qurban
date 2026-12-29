'use client'

import { useEffect, useId, useRef } from 'react'
import { ArrowLeft, X } from 'lucide-react'
import ModalPortal from './ModalPortal'
import { TOMBOL_IKON } from './gaya'

interface Props {
  judul: string
  keterangan?: React.ReactNode
  onClose: () => void
  onBack?: () => void
  kaki?: React.ReactNode
  lebar?: string
  /** Isian panjang: Escape dan ketukan di luar tidak menutup, supaya ketikan tidak hilang */
  kunci?: boolean
  children: React.ReactNode
}

/** Bukan <dialog>: toast (sonner) akan tertutup lapisan teratas browser. */
export default function Modal({ judul, keterangan, onClose, onBack, kaki, lebar = 'max-w-md', kunci, children }: Props) {
  const idJudul = useId()
  const latar = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const sebelum = document.activeElement as HTMLElement | null
    panel.current?.focus()
    // Halaman di belakang tidak bisa difokus atau dibaca; <section> milik toast dikecualikan
    const lain = [...document.body.children].filter((e): e is HTMLElement =>
      e instanceof HTMLElement && e !== latar.current && e.tagName !== 'SECTION' && !e.inert)
    lain.forEach((e) => { e.inert = true })
    const gulir = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => {
      lain.forEach((e) => { e.inert = false })
      document.documentElement.style.overflow = gulir
      sebelum?.focus()
    }
  }, [])

  return (
    <ModalPortal>
      <div
        ref={latar}
        className="fixed inset-0 z-[9999] flex overflow-y-auto bg-(--overlay) p-4"
        onMouseDown={(e) => { if (!kunci && e.target === e.currentTarget) onClose() }}
        onKeyDown={(e) => { if (!kunci && e.key === 'Escape') onClose() }}
      >
        <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={idJudul} tabIndex={-1}
          className={`m-auto w-full ${lebar} rounded-2xl border border-line bg-surface text-body shadow-(--shadow-modal) outline-none`}>
          <div className="sticky -top-4 z-10 flex items-center gap-2 rounded-t-2xl border-b border-line bg-surface py-2 pl-5 pr-2">
            {onBack && <button type="button" aria-label="Kembali" onClick={onBack} className={`${TOMBOL_IKON} -ml-3`}><ArrowLeft size={18} aria-hidden /></button>}
            <div className="min-w-0 flex-1 py-1">
              <h2 id={idJudul} className="text-base font-extrabold text-heading">{judul}</h2>
              {keterangan && <p className="mt-0.5 text-xs text-muted">{keterangan}</p>}
            </div>
            <button type="button" aria-label="Tutup" onClick={onClose} className={TOMBOL_IKON}><X size={18} aria-hidden /></button>
          </div>
          <div className="px-5 py-4">{children}</div>
          {kaki && <div className="sticky -bottom-4 flex gap-2.5 rounded-b-2xl border-t border-line bg-surface px-5 py-3 *:flex-1">{kaki}</div>}
        </div>
      </div>
    </ModalPortal>
  )
}
