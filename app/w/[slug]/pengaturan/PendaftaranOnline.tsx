'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Copy, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { AreaTeks, Isian, IsianRupiah, PilihSatu, salin } from '@/components/ui/kontrol'
import { KARTU, TOMBOL } from '@/components/ui/gaya'
import { pesanError } from '@/lib/errors'
import type { KontakPanitia, PengaturanDaftar } from '@/types'

const PAKET = [
  { kolom: 'sapi_a_aktif', label: 'Sapi A (patungan)' }, { kolom: 'sapi_b_aktif', label: 'Sapi B (penitipan)' }, { kolom: 'kambing_aktif', label: 'Kambing' },
] as const
const TEKS = ['nama_bank', 'kode_bank', 'no_rekening', 'atas_nama_rekening', 'info_rekening', 'info_pelaksanaan', 'info_porsi', 'catatan_pendaftaran'] as const
const SUBJUDUL = 'text-sm font-bold text-heading'

/** Buka atau tutup formulir publik, dan atur harga serta rekening yang tampil di sana. */
export default function PendaftaranOnline({ slug, awal }: { slug: string; awal: PengaturanDaftar }) {
  const router = useRouter()
  const [tersimpan, setTersimpan] = useState(awal)
  const [form, setForm] = useState(awal)
  const [menyimpan, setMenyimpan] = useState(false)
  const [tersalin, setTersalin] = useState(false)
  const dibuka = tersimpan.pendaftaran_dibuka
  const ubah = (isi: Partial<PengaturanDaftar>) => setForm((p) => ({ ...p, ...isi }))
  const teks = (kolom: (typeof TEKS)[number]) => ({
    value: form[kolom] ?? '', onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => ubah({ [kolom]: e.target.value }),
  })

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

      <div className="mt-3 space-y-2">
        <Saklar label="Buka Pendaftaran" aktif={dibuka} teks={['Dibuka', 'Ditutup']} menyimpan={menyimpan}
          onUbah={() => simpan({ pendaftaran_dibuka: !dibuka }, dibuka ? 'Pendaftaran online ditutup' : 'Pendaftaran online dibuka')} />
        {PAKET.map(({ kolom, label }) => (
          <Saklar key={kolom} label={`Paket ${label}`} aktif={tersimpan[kolom]} teks={['Aktif', 'Mati']} menyimpan={menyimpan}
            onUbah={() => simpan({ [kolom]: !tersimpan[kolom] }, `Paket ${label} ${tersimpan[kolom] ? 'dimatikan' : 'diaktifkan'}`)} />
        ))}
      </div>
      {dibuka && !PAKET.some(({ kolom }) => tersimpan[kolom]) && (
        <p className="mt-2 text-sm font-semibold text-(--proses)">Semua paket mati, jadi halaman pendaftaran tampil sebagai ditutup.</p>
      )}

      <form className="mt-5 space-y-5" onSubmit={(e) => {
        e.preventDefault()
        simpan({
          kambing_is_penitipan: form.kambing_is_penitipan,
          harga_sapi_a: form.harga_sapi_a, harga_sapi_b: form.harga_sapi_b, harga_kambing: form.harga_kambing,
          ...Object.fromEntries(TEKS.map((k) => [k, form[k] ?? ''])),
          cp_panitia: form.cp_panitia.filter((k) => k.nama.trim() || k.no_hp.trim()),
        }, 'Pengaturan pendaftaran disimpan')
      }}>
        <div className="space-y-3">
          <h3 className={SUBJUDUL}>Biaya</h3>
          <PilihSatu label="Label Kambing" nilai={form.kambing_is_penitipan ? 'titip' : 'paket'} onPilih={(v) => ubah({ kambing_is_penitipan: v === 'titip' })}
            pilihan={[{ key: 'titip', label: 'Penitipan Kambing' }, { key: 'paket', label: 'Paket Masjid' }]} />
          <div className="grid items-end gap-3 sm:grid-cols-3">
            <IsianRupiah label="Sapi A: harga per 1/7 (per orang)" nilai={form.harga_sapi_a} onUbah={(n) => ubah({ harga_sapi_a: n })} />
            <IsianRupiah label="Sapi B: biaya pemotongan per ekor" nilai={form.harga_sapi_b} onUbah={(n) => ubah({ harga_sapi_b: n })} />
            <IsianRupiah label={form.kambing_is_penitipan ? 'Kambing: biaya pemotongan per ekor' : 'Kambing: harga per ekor'} nilai={form.harga_kambing} onUbah={(n) => ubah({ harga_kambing: n })} />
          </div>
          <p className="text-xs text-muted">Dalam rupiah. Isi 0 bila gratis; kosong tampil sebagai &quot;tanya panitia&quot;. Biaya Sapi B berlaku untuk satu ekor, berapa pun jumlah namanya.</p>
        </div>

        <div className="space-y-3">
          <h3 className={SUBJUDUL}>Rekening</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Isian label="Nama Bank" maxLength={100} placeholder="Nama bank" {...teks('nama_bank')} />
            <Isian label="Kode Bank" maxLength={20} inputMode="numeric" placeholder="3 angka" {...teks('kode_bank')} />
            <Isian label="No. Rekening" maxLength={50} inputMode="numeric" {...teks('no_rekening')} />
            <Isian label="Atas Nama" maxLength={150} {...teks('atas_nama_rekening')} />
          </div>
          <AreaTeks label="Rekening Teks Bebas (opsional)" rows={2} maxLength={1000} petunjuk="Hanya tampil bila No. Rekening di atas kosong." {...teks('info_rekening')} />
        </div>

        <div className="space-y-3">
          <h3 className={SUBJUDUL}>Ketentuan</h3>
          <AreaTeks label="Info Pelaksanaan" rows={3} maxLength={2000} placeholder="Tanggal, jam, dan lokasi penyembelihan" {...teks('info_pelaksanaan')} />
          <AreaTeks label="Info Porsi" rows={3} maxLength={2000} placeholder="Bagian daging untuk pengqurban dan prioritas pembagian" {...teks('info_porsi')} />
          <AreaTeks label="Catatan untuk Pendaftar (opsional)" rows={3} maxLength={2000} placeholder="Batas pelunasan dan ketentuan lain" {...teks('catatan_pendaftaran')} />
        </div>

        <div className="space-y-3">
          <h3 className={SUBJUDUL}>Kontak Panitia (WhatsApp)</h3>
          <p className="text-xs text-muted">Maksimal 3 kontak. Nama dan nomornya tampil untuk umum di halaman pendaftaran.</p>
          {form.cp_panitia.map((k, i) => {
            const ubahKontak = (isi: Partial<KontakPanitia>) => ubah({ cp_panitia: form.cp_panitia.map((v, n) => n === i ? { ...v, ...isi } : v) })
            return (
              <div key={i} role="group" aria-label={`Kontak ${i + 1}`} className="grid gap-2.5 rounded-xl border border-line p-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
                <Isian label="Nama" maxLength={100} value={k.nama} onChange={(e) => ubahKontak({ nama: e.target.value })} />
                <Isian label="No. WhatsApp" type="tel" maxLength={20} placeholder="08xxxxxxxxxx" value={k.no_hp} onChange={(e) => ubahKontak({ no_hp: e.target.value })} />
                <Isian label="Peran (opsional)" maxLength={50} placeholder="Bendahara" value={k.peran ?? ''} onChange={(e) => ubahKontak({ peran: e.target.value })} />
                <button type="button" onClick={() => ubah({ cp_panitia: form.cp_panitia.filter((_, n) => n !== i) })} className={`${TOMBOL.sekunder} px-3`}>
                  <Trash2 size={16} aria-hidden /> Hapus<span className="sr-only"> kontak {i + 1}</span>
                </button>
              </div>
            )
          })}
          {form.cp_panitia.length < 3 && (
            <button type="button" onClick={() => ubah({ cp_panitia: [...form.cp_panitia, { nama: '', no_hp: '' }] })} className={TOMBOL.sekunder}><Plus size={16} aria-hidden /> Tambah Kontak</button>
          )}
        </div>
        <button type="submit" disabled={menyimpan} className={`${TOMBOL.utama} w-full sm:w-auto`}>{menyimpan ? 'Menyimpan...' : 'Simpan Pengaturan Pendaftaran'}</button>
      </form>
    </section>
  )
}

function Saklar({ label, aktif, teks, menyimpan, onUbah }: { label: string; aktif: boolean; teks: [string, string]; menyimpan: boolean; onUbah: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={aktif} disabled={menyimpan} onClick={onUbah}
      className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-line-strong px-3.5 text-left text-sm font-semibold text-body hover:bg-surface-2 disabled:cursor-not-allowed">
      {label}
      <span className="flex items-center gap-2">
        <span className={aktif ? 'text-primary-text' : 'text-muted'}>{teks[aktif ? 0 : 1]}</span>
        <span aria-hidden className={`flex h-6 w-11 items-center rounded-full p-0.5 ${aktif ? 'justify-end bg-primary-solid' : 'bg-(--disabled)'}`}>
          <span className="h-5 w-5 rounded-full bg-white" />
        </span>
      </span>
    </button>
  )
}
