'use client'

import { useEffect, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { useDiBrowser } from '@/lib/useDiBrowser'
import { TOMBOL } from '@/components/ui/gaya'

/** Muat ulang data server: lewat tombol, tiap 30 detik, dan saat tab dibuka lagi. Berhenti selama tab tersembunyi. */
export default function SegarkanData({ waktu }: { waktu: string }) {
  const router = useRouter()
  const [memuat, mulai] = useTransition()
  const diBrowser = useDiBrowser()

  useEffect(() => {
    const segarkan = () => { if (!document.hidden && navigator.onLine) router.refresh() }
    const timer = setInterval(segarkan, 30_000)
    document.addEventListener('visibilitychange', segarkan)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', segarkan)
    }
  }, [router])

  return (
    <div className="flex items-center gap-2.5">
      <p className="text-right text-xs text-muted">
        Diperbarui<br />
        {/* Jam lokal perangkat, jadi baru diisi di browser */}
        <time dateTime={waktu} className="font-semibold text-body">
          {diBrowser ? new Date(waktu).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '--.--.--'}
        </time>
      </p>
      <button type="button" aria-label="Segarkan data" disabled={memuat} onClick={() => mulai(() => router.refresh())} className={`${TOMBOL.sekunder} px-3`}>
        <RefreshCw size={16} aria-hidden className={memuat ? 'animate-spin' : ''} />
        <span className="hidden sm:inline">Segarkan</span>
      </button>
    </div>
  )
}
