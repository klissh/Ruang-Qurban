'use client'

import { useId, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { INPUT, LABEL, TOMBOL_IKON } from '@/components/ui/gaya'

export default function IsianSandi({ label, nilai, onUbah, baru = false, petunjuk }: {
  label: string; nilai: string; onUbah: (v: string) => void; baru?: boolean; petunjuk?: React.ReactNode
}) {
  const id = useId()
  const [terlihat, setTerlihat] = useState(false)
  return (
    <div>
      <label htmlFor={id} className={LABEL}>{label}</label>
      <div className="relative">
        <input id={id} type={terlihat ? 'text' : 'password'} value={nilai} onChange={(e) => onUbah(e.target.value)} required
          autoComplete={baru ? 'new-password' : 'current-password'} aria-describedby={petunjuk ? `${id}-p` : undefined}
          className={`${INPUT} pr-12`} />
        <button type="button" onClick={() => setTerlihat((v) => !v)} aria-pressed={terlihat}
          aria-label={`Tampilkan ${label.toLowerCase()}`} className={`${TOMBOL_IKON} absolute right-0 top-0`}>
          {terlihat ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
        </button>
      </div>
      {petunjuk && <p id={`${id}-p`} className="mt-1 text-xs text-muted">{petunjuk}</p>}
    </div>
  )
}

/** Password baru dan ulangannya, dengan petunjuk langsung bila belum sama. */
export function SandiBaru({ sandi, ulang, onSandi, onUlang }: {
  sandi: string; ulang: string; onSandi: (v: string) => void; onUlang: (v: string) => void
}) {
  return (
    <>
      <IsianSandi label="Password" baru nilai={sandi} onUbah={onSandi} petunjuk="Minimal 6 karakter. Lebih panjang lebih aman." />
      <IsianSandi label="Ulangi Password" baru nilai={ulang} onUbah={onUlang}
        petunjuk={ulang && (ulang === sandi
          ? <span className="font-semibold text-primary-text">Password sudah sama</span>
          : <span className="font-semibold text-gagal">Password belum sama</span>)} />
    </>
  )
}

/** Null bila password baru boleh dipakai. */
export function periksaSandi(sandi: string, ulang: string): string | null {
  if (sandi.length < 6) return 'Password minimal 6 karakter'
  return sandi === ulang ? null : 'Ulangan password belum sama'
}
