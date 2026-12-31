'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { RefreshCw, TriangleAlert, X } from 'lucide-react'
import { TOMBOL, TOMBOL_IKON } from '@/components/ui/gaya'
import { useWorkspace } from '@/context/WorkspaceContext'
import { pesanError } from '@/lib/errors'
import type { HasilWa, KirimUlangWa } from '@/types'

/** Hasil kirim satu hewan atau satu pendaftaran, dan cara mengulangnya. */
export interface Kabar { label: string; wa: HasilWa; ulang: KirimUlangWa }

/** Hasil WhatsApp apa adanya: yang gagal tinggal di layar bersama tombol Kirim Ulang sampai terkirim atau ditutup. */
export function useKabarWa() {
  const { isDemo } = useWorkspace()
  const [gagal, setGagal] = useState<Kabar[]>([])
  const [mengirim, setMengirim] = useState(false)

  function catat(baru: Kabar[]) {
    const jumlah = (k: 'terkirim' | 'gagal' | 'dilewati') => baru.reduce((n, b) => n + b.wa[k], 0)
    if (baru.some((b) => b.wa.tidak_aktif)) {
      if (!isDemo) toast.warning('WhatsApp belum aktif di server, jadi tidak ada pesan yang terkirim.')
    } else if (jumlah('terkirim') || jumlah('dilewati')) {
      const isi = [jumlah('terkirim') && `${jumlah('terkirim')} terkirim`, jumlah('dilewati') && `${jumlah('dilewati')} dilewati karena tidak punya nomor yang valid`]
      toast[jumlah('terkirim') ? 'info' : 'warning'](`WhatsApp: ${isi.filter(Boolean).join(', ')}`)
    }
    // Hasil terbaru menggantikan hasil lama hewan atau pendaftaran yang sama
    setGagal((p) => [...p.filter((g) => !baru.some((b) => b.ulang.id === g.ulang.id)), ...baru.filter((b) => b.wa.gagal > 0)])
  }

  async function kirimUlang() {
    setMengirim(true)
    const hasil = await Promise.allSettled(gagal.map(async (g): Promise<Kabar> => {
      const id_jamaah = g.wa.daftar_gagal.map((d) => d.id).filter((id) => id !== g.ulang.id)
      const res = await fetch('/api/wa/kirim-ulang', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(g.ulang.jenis === 'STATUS' && id_jamaah.length ? { ...g.ulang, id_jamaah } : g.ulang),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      return { ...g, wa: data.wa }
    }))
    catat(hasil.flatMap((h) => h.status === 'fulfilled' ? [h.value] : []))
    const galat = hasil.find((h) => h.status === 'rejected')
    if (galat) toast.error(pesanError(galat.reason, 'Gagal mengirim ulang WhatsApp'))
    setMengirim(false)
  }

  const total = gagal.reduce((n, g) => n + g.wa.gagal, 0)
  const nama = gagal.flatMap((g) => g.wa.daftar_gagal.map((d) => d.id === g.ulang.id ? g.label : `${d.nama} (${g.label})`))
  const panel = total > 0 && (
    <section role="alert" aria-label="WhatsApp gagal terkirim" className="rounded-2xl border border-(--gagal-line) bg-gagal-soft p-3 text-sm text-gagal">
      <div className="flex items-start gap-2">
        <TriangleAlert size={18} aria-hidden className="mt-0.5 flex-shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-bold">{total} pesan WhatsApp gagal terkirim</p>
          <p className="mt-0.5 break-words">{nama.slice(0, 5).join(', ')}{nama.length > 5 && ` dan ${nama.length - 5} lainnya`}. Datanya sudah tersimpan, hanya pesannya yang belum sampai.</p>
        </div>
        <button type="button" aria-label="Tutup pemberitahuan WhatsApp" onClick={() => setGagal([])} disabled={mengirim} className={`${TOMBOL_IKON} -mr-1 -mt-1.5 flex-shrink-0`}><X size={18} aria-hidden /></button>
      </div>
      <button type="button" onClick={kirimUlang} disabled={mengirim} className={`${TOMBOL.sekunder} mt-2 w-full sm:w-auto`}>
        <RefreshCw size={16} aria-hidden /> {mengirim ? 'Mengirim...' : 'Kirim Ulang WA'}
      </button>
    </section>
  )
  return { catat, panel }
}
