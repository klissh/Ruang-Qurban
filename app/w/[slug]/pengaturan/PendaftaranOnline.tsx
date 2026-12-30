'use client'

import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { useRouter } from 'next/navigation'
import { Check, Copy, Loader2, Plus, Trash2, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { AreaTeks, Isian, IsianRupiah, PilihSatu, salin } from '@/components/ui/kontrol'
import { KARTU, TOMBOL } from '@/components/ui/gaya'
import { pesanError } from '@/lib/errors'
import { MAX_RUPIAH } from '@/lib/pendaftaran'
import type { KontakPanitia, PengaturanDaftar } from '@/types'

const PAKET = [
  { kolom: 'sapi_a_aktif', label: 'Sapi A (patungan)' }, { kolom: 'sapi_b_aktif', label: 'Sapi B (penitipan)' }, { kolom: 'kambing_aktif', label: 'Kambing' },
] as const
const TEKS = ['nama_bank', 'kode_bank', 'no_rekening', 'atas_nama_rekening', 'info_rekening', 'info_pelaksanaan', 'info_porsi', 'porsi_sapi', 'porsi_kambing', 'catatan_pendaftaran'] as const
const PERINGATAN = 'Minimal 1 paket harus aktif agar jamaah bisa mendaftar'
const SUBJUDUL = 'text-sm font-bold text-heading'

type KolomSaklar = 'pendaftaran_dibuka' | (typeof PAKET)[number]['kolom']

/** Isian yang ikut tombol Simpan. Saklar tidak termasuk karena tersimpan sendiri. */
const isiForm = (p: PengaturanDaftar) => ({
  kambing_is_penitipan: p.kambing_is_penitipan,
  harga_sapi_a: p.harga_sapi_a, harga_sapi_b: p.harga_sapi_b, harga_kambing: p.harga_kambing,
  ...Object.fromEntries(TEKS.map((k) => [k, p[k] ?? ''])),
  cp_panitia: p.cp_panitia.filter((k) => k.nama.trim() || k.no_hp.trim()),
})

/** Buka atau tutup formulir publik, dan atur harga serta rekening yang tampil di sana. */
export default function PendaftaranOnline({ slug, awal, onKotor }: { slug: string; awal: PengaturanDaftar; onKotor: (kotor: boolean) => void }) {
  const router = useRouter()
  const [tersimpan, setTersimpan] = useState(awal)
  const [form, setForm] = useState(awal)
  const [menyimpan, setMenyimpan] = useState(false)
  const [saklarProses, setSaklarProses] = useState<KolomSaklar | null>(null)
  const [tersalin, setTersalin] = useState(false)
  const dibuka = tersimpan.pendaftaran_dibuka
  const paketAktif = PAKET.filter(({ kolom }) => tersimpan[kolom]).length
  const belumDisimpan = JSON.stringify(isiForm(form)) !== JSON.stringify(isiForm(tersimpan))
  const hargaLewat = [form.harga_sapi_a, form.harga_sapi_b, form.harga_kambing].some((n) => (n ?? 0) > MAX_RUPIAH)
  useEffect(() => { onKotor(belumDisimpan); return () => onKotor(false) }, [belumDisimpan, onKotor])
  const ubah = (isi: Partial<PengaturanDaftar>) => setForm((p) => ({ ...p, ...isi }))
  const teks = (kolom: (typeof TEKS)[number]) => ({
    value: form[kolom] ?? '', onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => ubah({ [kolom]: e.target.value }),
  })

  async function kirim(isi: Partial<PengaturanDaftar>, pesan: string) {
    const res = await fetch('/api/workspace', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(isi) })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error)
    toast.success(pesan)
    router.refresh()
  }

  async function simpan() {
    const isi = isiForm(form)
    setMenyimpan(true)
    try {
      await kirim(isi, 'Pengaturan pendaftaran disimpan')
      setTersimpan((p) => ({ ...p, ...isi }))
    } catch (e) { toast.error(pesanError(e, 'Gagal menyimpan pengaturan')) }
    finally { setMenyimpan(false) }
  }

  // Saklar bergeser lebih dulu, lalu dikembalikan bila server menolak. Semua saklar terkunci selama proses,
  // supaya dua ketukan cepat tidak mematikan dua paket terakhir sekaligus.
  async function geser(tombol: HTMLButtonElement, kolom: KolomSaklar, pesan: string) {
    const baru = !tersimpan[kolom]
    if (kolom === 'pendaftaran_dibuka' ? baru && paketAktif === 0 : dibuka && !baru && paketAktif === 1) { toast.error(`${PERINGATAN}.`); return }
    setTersimpan((p) => ({ ...p, [kolom]: baru }))
    setSaklarProses(kolom)
    try {
      await kirim({ [kolom]: baru }, pesan)
    } catch (e) {
      setTersimpan((p) => ({ ...p, [kolom]: !baru }))
      toast.error(`Perubahan dibatalkan. ${pesanError(e, 'Gagal menyimpan pengaturan')}`)
    } finally {
      flushSync(() => setSaklarProses(null))
      // Tombol yang terkunci kehilangan fokus; kembalikan untuk pengguna keyboard
      if (document.activeElement === document.body) tombol.focus({ preventScroll: true })
    }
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

      <div className="mt-4">
        <Saklar utama label="Buka Pendaftaran Online" aktif={dibuka} teks={['Dibuka', 'Ditutup']} terkunci={saklarProses !== null} proses={saklarProses === 'pendaftaran_dibuka'}
          onUbah={(b) => geser(b, 'pendaftaran_dibuka', dibuka ? 'Pendaftaran online ditutup' : 'Pendaftaran online dibuka')} />
      </div>
      <div role="group" aria-labelledby="judul-paket" className="ml-3 mt-2 border-l-2 border-line pl-3 sm:ml-4 sm:pl-4">
        <h3 id="judul-paket" className="py-2 text-sm font-semibold text-body">Paket yang ditawarkan saat pendaftaran dibuka</h3>
        {/* Teks di dalam panel redup memakai warna paling tegas, supaya tetap di atas 4,5:1 setelah diredupkan */}
        <div className={`space-y-2 transition-opacity duration-150 motion-reduce:transition-none ${dibuka ? '' : 'opacity-65'}`}>
          {PAKET.map(({ kolom, label }) => (
            <Saklar key={kolom} label={`Paket ${label}`} aktif={tersimpan[kolom]} teks={[dibuka ? 'Aktif' : 'Disiapkan', 'Mati']} netral={!dibuka}
              terkunci={saklarProses !== null} proses={saklarProses === kolom}
              onUbah={(b) => geser(b, kolom, `Paket ${label} ${tersimpan[kolom] ? 'dimatikan' : 'diaktifkan'}`)} />
          ))}
        </div>
        {!dibuka && <p className="mt-2 text-xs text-muted">Konfigurasi paket tersimpan — tidak tampil ke jamaah selama pendaftaran ditutup.</p>}
      </div>
      {paketAktif === 0 && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-(--proses-line) bg-(--proses-soft) px-3.5 py-3 text-sm font-semibold text-(--proses)">
          <TriangleAlert size={18} aria-hidden className="mt-px flex-shrink-0" /> {PERINGATAN}
        </p>
      )}
      <p className="mt-4 border-t border-line pt-4 text-xs text-muted">Saklar di atas langsung tersimpan. Isian di bawah baru berlaku setelah Anda menekan Simpan.</p>

      <form className="mt-4 space-y-5" onSubmit={(e) => { e.preventDefault(); simpan() }}>
        <div className="space-y-3">
          <h3 className={SUBJUDUL}>Biaya</h3>
          <PilihSatu label="Label Kambing" nilai={form.kambing_is_penitipan ? 'titip' : 'paket'} onPilih={(v) => ubah({ kambing_is_penitipan: v === 'titip' })}
            pilihan={[{ key: 'titip', label: 'Penitipan Kambing' }, { key: 'paket', label: 'Paket Masjid' }]} />
          <div className={`grid gap-3 sm:grid-cols-3 ${hargaLewat ? '' : 'items-end'}`}>
            <IsianRupiah label="Sapi A: harga per 1/7 (per orang)" nilai={form.harga_sapi_a} onUbah={(n) => ubah({ harga_sapi_a: n })} />
            <IsianRupiah label="Sapi B: biaya pemotongan per ekor" nilai={form.harga_sapi_b} onUbah={(n) => ubah({ harga_sapi_b: n })} />
            <IsianRupiah label={form.kambing_is_penitipan ? 'Kambing: biaya pemotongan per ekor' : 'Kambing: harga per ekor'} nilai={form.harga_kambing} onUbah={(n) => ubah({ harga_kambing: n })} />
          </div>
          <p className="text-xs text-muted">Dalam rupiah. Isi 0 bila gratis; kosong tampil sebagai &quot;tanya panitia&quot;. Biaya Sapi B berlaku untuk satu ekor, berapa pun jumlah namanya.</p>
        </div>

        <div className="space-y-3">
          <h3 className={SUBJUDUL}>Hak / Porsi Daging per Pengqurban (opsional)</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Isian label="Porsi Sapi (per 1/7 orang)" maxLength={200} placeholder="Mis. 2 kg daging + 5 kantong" {...teks('porsi_sapi')}
              petunjuk={!form.porsi_sapi?.trim() && form.info_porsi?.trim() ? 'Selama kosong, yang tampil adalah Info Porsi di bagian Ketentuan.' : undefined} />
            <Isian label="Porsi Kambing (per 1 ekor)" maxLength={200} placeholder="Mis. 1/3 bagian daging" {...teks('porsi_kambing')} />
          </div>
          <p className="text-xs text-muted">Tampil langsung pada kartu pilihan paket dan tanda terima jamaah. Kosongkan bila tidak dicantumkan.</p>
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
        {/* Menempel di bawah layar selama ada yang belum disimpan, karena tombolnya jauh dari isian pertama */}
        <div className={`flex flex-col gap-2 sm:flex-row-reverse sm:items-center sm:justify-end sm:gap-3 ${belumDisimpan
          ? 'sticky bottom-[calc(var(--nav-bawah)+0.5rem)] z-10 rounded-xl border border-(--proses-line) bg-surface p-2.5 shadow-(--shadow-modal) lg:bottom-3' : ''}`}>
          <p role="status" className="text-sm font-semibold text-(--proses) empty:hidden">{belumDisimpan && 'Perubahan belum disimpan'}</p>
          <button type="submit" disabled={menyimpan || hargaLewat} className={`${TOMBOL.utama} w-full sm:w-auto`}>{menyimpan ? 'Menyimpan...' : 'Simpan Pengaturan Pendaftaran'}</button>
        </div>
      </form>
    </section>
  )
}

export function Saklar({ label, aktif, teks, utama, netral, terkunci, proses, onUbah }: {
  label: string; aktif: boolean; teks: [string, string]; utama?: boolean; netral?: boolean; terkunci: boolean; proses: boolean; onUbah: (tombol: HTMLButtonElement) => void
}) {
  return (
    <button type="button" role="switch" aria-checked={aktif} aria-busy={proses} disabled={terkunci} onClick={(e) => onUbah(e.currentTarget)}
      className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 text-left text-sm leading-tight disabled:cursor-not-allowed ${utama
        ? `min-h-14 font-bold text-heading ${aktif ? 'border-primary-line bg-primary-soft' : 'border-line-strong bg-surface-2'}`
        : `min-h-12 border-line-strong bg-surface font-semibold hover:bg-surface-2 ${netral ? 'text-heading' : 'text-body'}`}`}>
      {label}
      <span className="flex flex-shrink-0 items-center gap-2">
        {proses
          ? <span className="flex items-center gap-1.5 text-xs font-semibold"><Loader2 size={14} aria-hidden className="animate-spin" /> Menyimpan...</span>
          : <span className={netral ? '' : aktif ? 'text-primary-text' : 'text-muted'}>{teks[aktif ? 0 : 1]}</span>}
        <span aria-hidden className={`h-6 w-11 rounded-full p-0.5 transition-colors duration-150 motion-reduce:transition-none ${aktif ? 'bg-primary-solid' : 'bg-(--disabled)'}`}>
          <span className={`block h-5 w-5 rounded-full bg-white transition-transform duration-150 motion-reduce:transition-none ${aktif ? 'translate-x-5' : ''}`} />
        </span>
      </span>
    </button>
  )
}
