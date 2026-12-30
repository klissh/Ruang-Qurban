'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { AreaTeks, IsianRupiah, salin } from '@/components/ui/kontrol'
import { KARTU, TOMBOL } from '@/components/ui/gaya'
import { pesanError } from '@/lib/errors'
import type { PengaturanDaftar } from '@/types'

/** Buka atau tutup formulir publik, dan atur harga serta rekening yang tampil di sana. */
export default function PendaftaranOnline({ slug, awal }: { slug: string; awal: PengaturanDaftar }) {
  const router = useRouter()
  const [tersimpan, setTersimpan] = useState(awal)
  const [form, setForm] = useState(awal)
  const [menyimpan, setMenyimpan] = useState(false)
  const [tersalin, setTersalin] = useState(false)
  const dibuka = tersimpan.pendaftaran_dibuka
  const ubah = (isi: Partial<PengaturanDaftar>) => setForm((p) => ({ ...p, ...isi }))

  async function simpan(isi: Partial<PengaturanDaftar>, pesan: string) {
    setMenyimpan(true)
    try {
      const res = await fetch('/api/workspace', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(isi) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setTersimpan((p) => ({ ...p, ...isi }))
      toast.success(pesan)
      router.refresh()
    } catch (e) { toast.error(pesanError(e, 'Gagal menyimpan pengaturan')) }
    finally { setMenyimpan(false) }
  }

  async function salinLink() {
    if (!await salin(`${window.location.origin}/daftar/${slug}`)) return
    setTersalin(true)
    setTimeout(() => setTersalin(false), 2000)
  }

  return (
    <section className={`${KARTU} p-4`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-body">Pendaftaran Online Jamaah</h2>
          <p className="mt-0.5 text-sm text-muted">
            {dibuka ? 'Dibuka. Pendaftar masuk ke menu Pendaftaran dan menunggu persetujuan panitia.' : 'Ditutup. Halaman pendaftaran hanya menampilkan pemberitahuan.'}
          </p>
        </div>
        <button type="button" onClick={salinLink} className={`${TOMBOL.sekunder} sm:min-w-52`}>
          {tersalin ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
          <span aria-live="polite">{tersalin ? 'Tersalin!' : 'Salin Link Pendaftaran'}</span>
        </button>
      </div>

      <button type="button" role="switch" aria-checked={dibuka} disabled={menyimpan}
        onClick={() => simpan({ pendaftaran_dibuka: !dibuka }, dibuka ? 'Pendaftaran online ditutup' : 'Pendaftaran online dibuka')}
        className="mt-3 flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-line-strong px-3.5 text-left text-sm font-semibold text-body hover:bg-surface-2 disabled:cursor-not-allowed">
        Buka Pendaftaran
        <span className="flex items-center gap-2">
          <span className={dibuka ? 'text-primary-text' : 'text-muted'}>{dibuka ? 'Dibuka' : 'Ditutup'}</span>
          <span aria-hidden className={`flex h-6 w-11 items-center rounded-full p-0.5 ${dibuka ? 'justify-end bg-primary-solid' : 'bg-(--disabled)'}`}>
            <span className="h-5 w-5 rounded-full bg-white" />
          </span>
        </span>
      </button>

      <form className="mt-4 space-y-3" onSubmit={(e) => {
        e.preventDefault()
        simpan({
          harga_sapi_a: form.harga_sapi_a, harga_sapi_b: form.harga_sapi_b, harga_kambing: form.harga_kambing,
          info_rekening: form.info_rekening ?? '', catatan_pendaftaran: form.catatan_pendaftaran ?? '',
        }, 'Harga dan rekening disimpan')
      }}>
        <div className="grid gap-3 sm:grid-cols-3">
          <IsianRupiah label="Sapi Tipe A per orang (Rp)" nilai={form.harga_sapi_a} onUbah={(n) => ubah({ harga_sapi_a: n })} />
          <IsianRupiah label="Sapi Tipe B per orang (Rp)" nilai={form.harga_sapi_b} onUbah={(n) => ubah({ harga_sapi_b: n })} />
          <IsianRupiah label="Kambing (Rp)" nilai={form.harga_kambing} onUbah={(n) => ubah({ harga_kambing: n })} />
        </div>
        <AreaTeks label="Info Rekening" rows={3} maxLength={1000} placeholder={'BSI 7123456789\na.n. DKM Masjid Al-Ikhlas'}
          value={form.info_rekening ?? ''} onChange={(e) => ubah({ info_rekening: e.target.value })} />
        <AreaTeks label="Catatan untuk Pendaftar (opsional)" rows={3} maxLength={2000} placeholder="Batas pelunasan, kontak panitia, dan ketentuan lain"
          value={form.catatan_pendaftaran ?? ''} onChange={(e) => ubah({ catatan_pendaftaran: e.target.value })} />
        <button type="submit" disabled={menyimpan} className={`${TOMBOL.utama} w-full sm:w-auto`}>{menyimpan ? 'Menyimpan...' : 'Simpan Harga & Rekening'}</button>
      </form>
    </section>
  )
}
