'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Loader2 } from 'lucide-react'
import { TOMBOL } from '@/components/ui/gaya'
import { pesanError, PESAN_INTERNET_PUTUS, PESAN_LAYANAN_OFFLINE } from '@/lib/errors'

export default function TombolDemo({ label }: { label: string }) {
  const router = useRouter()
  const [memuat, setMemuat] = useState(false)
  const [galat, setGalat] = useState('')

  async function mulai() {
    setMemuat(true)
    setGalat('')
    try {
      // Baru diunduh saat diklik, supaya halaman depan tetap ringan di HP
      const { createClient } = await import('@/lib/supabase/client')
      const { auth } = createClient()
      const pasang = () => fetch('/api/demo/attach', { method: 'POST' })

      const { data: { session } } = await auth.getSession()
      // Akun sungguhan yang masuk lewat tab lain: jangan ditimpa sesi demo
      if (session && !session.user.is_anonymous) return router.refresh()

      let res = session && await pasang()
      // Belum ada sesi, atau akun anonim lamanya sudah dibersihkan
      if (!res || res.status === 401) {
        if (session) await auth.signOut({ scope: 'local' })
        const { error } = await auth.signInAnonymously()
        if (error) throw new Error(
          !error.status ? PESAN_INTERNET_PUTUS
          : error.status === 429 ? 'Demo sedang ramai dari jaringan Anda. Coba lagi beberapa saat lagi.'
          : error.status >= 500 ? PESAN_LAYANAN_OFFLINE
          : 'Mode demo belum aktif. Coba lacak kode contoh DEMO-2026.')
        res = await pasang()
      }
      const hasil = await res.json()
      if (!res.ok) {
        await auth.signOut({ scope: 'local' })
        throw new Error(hasil.error)
      }
      router.push(`/w/${hasil.slug}/analitik`)
    } catch (e) {
      setGalat(pesanError(e, 'Demo gagal dibuka. Coba lagi.'))
      setMemuat(false)
    }
  }

  return (
    <div>
      <button type="button" onClick={mulai} disabled={memuat} className={`${TOMBOL.utama} min-h-13 w-full whitespace-nowrap px-5 text-base`}>
        {memuat ? <><Loader2 size={18} aria-hidden className="animate-spin" /> Menyiapkan demo...</> : <>{label} <ArrowRight size={18} aria-hidden /></>}
      </button>
      {galat && <p role="alert" className="mt-2 text-sm font-semibold text-gagal">{galat}</p>}
    </div>
  )
}
