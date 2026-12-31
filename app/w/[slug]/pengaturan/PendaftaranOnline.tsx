'use client'

import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { useRouter } from 'next/navigation'
import { Check, Copy, Loader2, Pencil, Plus, Trash2, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import Modal from '@/components/ui/Modal'
import { AreaTeks, Isian, salin } from '@/components/ui/kontrol'
import { KARTU, TOMBOL } from '@/components/ui/gaya'
import { pesanError } from '@/lib/errors'
import { labelPaket, MAKS_PAKET, POLA_PAKET } from '@/lib/paket'
import { rupiah } from '@/lib/pendaftaran'
import type { KontakPanitia, Paket, PengaturanDaftar } from '@/types'
import ModalPaket from './ModalPaket'

const TEKS = ['nama_bank', 'kode_bank', 'no_rekening', 'atas_nama_rekening', 'info_rekening', 'info_pelaksanaan', 'info_porsi', 'catatan_pendaftaran'] as const
const PERINGATAN = 'Minimal 1 paket harus aktif agar jamaah bisa mendaftar'
const SUBJUDUL = 'text-sm font-bold text-heading'

/** Isian yang ikut tombol Simpan. Saklar tidak termasuk karena tersimpan sendiri. */
const isiForm = (p: PengaturanDaftar) => ({
  ...Object.fromEntries(TEKS.map((k) => [k, p[k] ?? ''])),
  cp_panitia: p.cp_panitia.filter((k) => k.nama.trim() || k.no_hp.trim()),
})

/** Buka atau tutup formulir publik, dan atur paket serta rekening yang tampil di sana. */
export default function PendaftaranOnline({ slug, awal, paketAwal, paketTerpakai, onKotor }: {
  slug: string; awal: PengaturanDaftar; paketAwal: Paket[]; paketTerpakai: string[]; onKotor: (kotor: boolean) => void
}) {
  const router = useRouter()
  const [tersimpan, setTersimpan] = useState(awal)
  const [form, setForm] = useState(awal)
  const [menyimpan, setMenyimpan] = useState(false)
  const [saklarProses, setSaklarProses] = useState<string | null>(null) // 'pendaftaran' atau id paket
  const [paket, setPaket] = useState(paketAwal)
  const [paketLama, setPaketLama] = useState(paketAwal)
  if (paketLama !== paketAwal) { setPaketLama(paketAwal); setPaket(paketAwal) } // hasil router.refresh()
  const [modal, setModal] = useState<{ jenis: 'isi'; paket: Paket | null } | { jenis: 'hapus'; paket: Paket } | null>(null)
  const [menghapus, setMenghapus] = useState(false)
  const [paketKotor, setPaketKotor] = useState(false)
  const [tersalin, setTersalin] = useState(false)
  const dibuka = tersimpan.pendaftaran_dibuka
  const paketAktif = paket.filter((p) => p.aktif).length
  const belumDisimpan = JSON.stringify(isiForm(form)) !== JSON.stringify(isiForm(tersimpan))
  useEffect(() => { onKotor(belumDisimpan || paketKotor); return () => onKotor(false) }, [belumDisimpan, paketKotor, onKotor])
  const ubah = (isi: Partial<PengaturanDaftar>) => setForm((p) => ({ ...p, ...isi }))
  const teks = (kolom: (typeof TEKS)[number]) => ({
    value: form[kolom] ?? '', onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => ubah({ [kolom]: e.target.value }),
  })

  async function kirim(alamat: string, isi: object, pesan: string) {
    const res = await fetch(alamat, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(isi) })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error)
    toast.success(pesan)
    router.refresh()
  }

  async function simpan() {
    const isi = isiForm(form)
    setMenyimpan(true)
    try {
      await kirim('/api/workspace', isi, 'Pengaturan pendaftaran disimpan')
      setTersimpan((p) => ({ ...p, ...isi }))
    } catch (e) { toast.error(pesanError(e, 'Gagal menyimpan pengaturan')) }
    finally { setMenyimpan(false) }
  }

  // Saklar bergeser lebih dulu, lalu dikembalikan bila server menolak. Semua saklar terkunci selama proses,
  // supaya dua ketukan cepat tidak mematikan dua paket terakhir sekaligus.
  async function geser(tombol: HTMLButtonElement, p?: Paket) {
    const baru = !(p ? p.aktif : dibuka)
    if (p ? dibuka && !baru && paketAktif === 1 : baru && paketAktif === 0) { toast.error(`${PERINGATAN}.`); return }
    const pasang = (nilai: boolean) => p
      ? setPaket((l) => l.map((x) => x.id === p.id ? { ...x, aktif: nilai } : x))
      : setTersimpan((l) => ({ ...l, pendaftaran_dibuka: nilai }))
    pasang(baru)
    setSaklarProses(p?.id ?? 'pendaftaran')
    try {
      if (p) await kirim('/api/paket', { id: p.id, aktif: baru }, `Paket ${labelPaket(p)} ${baru ? 'diaktifkan' : 'dimatikan'}`)
      else await kirim('/api/workspace', { pendaftaran_dibuka: baru }, `Pendaftaran online ${baru ? 'dibuka' : 'ditutup'}`)
    } catch (e) {
      pasang(!baru)
      toast.error(`Perubahan dibatalkan. ${pesanError(e, 'Gagal menyimpan pengaturan')}`)
    } finally {
      flushSync(() => setSaklarProses(null))
      // Tombol yang terkunci kehilangan fokus; kembalikan untuk pengguna keyboard
      if (document.activeElement === document.body) tombol.focus({ preventScroll: true })
    }
  }

  async function hapus(p: Paket) {
    setMenghapus(true)
    try {
      const res = await fetch(`/api/paket?id=${p.id}`, { method: 'DELETE' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setPaket((l) => l.filter((x) => x.id !== p.id))
      setModal(null)
      toast.success(`Paket ${labelPaket(p)} dihapus`)
    } catch (e) { toast.error(pesanError(e, 'Gagal menghapus paket')) }
    finally { setMenghapus(false); router.refresh() }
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
        <Saklar utama label="Buka Pendaftaran Online" aktif={dibuka} teks={['Dibuka', 'Ditutup']} terkunci={saklarProses !== null} proses={saklarProses === 'pendaftaran'} onUbah={(b) => geser(b)} />
      </div>
      <div role="group" aria-labelledby="judul-paket" className="ml-3 mt-2 border-l-2 border-line pl-3 sm:ml-4 sm:pl-4">
        <h3 id="judul-paket" className="py-2 text-sm font-semibold text-body">Paket yang ditawarkan saat pendaftaran dibuka</h3>
        <ul className="grid gap-2 lg:grid-cols-2">
          {paket.map((p) => (
            <li key={p.id} className="flex flex-col rounded-xl border border-line-strong bg-surface p-2">
              <Saklar label={<span className="min-w-0 break-words py-1.5">
                <span className="mr-1.5 whitespace-nowrap text-xs font-bold text-primary-text">Tipe {p.kode_huruf}</span>
                {p.is_default && <span className="whitespace-nowrap rounded-md border border-line-strong px-1.5 text-[11px] font-semibold text-muted">Bawaan</span>}
                <span className="block text-heading">{p.nama}</span>
              </span>} aktif={p.aktif} teks={[dibuka ? 'Aktif' : 'Disiapkan', 'Mati']} netral={!dibuka}
                terkunci={saklarProses !== null} proses={saklarProses === p.id} onUbah={(b) => geser(b, p)} />
              <div className="flex-1 px-1.5 pt-2 text-xs text-muted">
                <p className="break-words">{p.deskripsi ?? POLA_PAKET[p.pola_paket].label}</p>
                <p className="mt-0.5 text-sm font-bold text-heading">{p.harga ? rupiah(p.harga) : 'Gratis'} <span className="text-xs font-normal text-muted">per {p.model_harga === 'PER_ORANG' ? 'orang' : 'ekor'}</span></p>
                {p.porsi && <p className="mt-0.5 break-words">Jatah: {p.porsi}</p>}
                {p.aktif && p.harga === 0 && <p className="mt-0.5 font-semibold text-(--proses)">Harga masih Rp0, jamaah akan melihat &quot;Gratis&quot;.</p>}
                {!p.is_default && paketTerpakai.includes(p.id) && <p className="mt-0.5">Sudah dipakai di data aktif — matikan saklar jika tidak ditawarkan lagi</p>}
              </div>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => setModal({ jenis: 'isi', paket: p })} className={`${TOMBOL.sekunder} flex-1 px-3`}><Pencil size={16} aria-hidden /> Ubah<span className="sr-only"> paket {labelPaket(p)}</span></button>
                {!p.is_default && !paketTerpakai.includes(p.id) && (
                  <button type="button" onClick={() => setModal({ jenis: 'hapus', paket: p })} className={`${TOMBOL.bahayaLembut} px-3`}><Trash2 size={16} aria-hidden /> Hapus Paket<span className="sr-only"> {labelPaket(p)}</span></button>
                )}
              </div>
            </li>
          ))}
        </ul>
        {paket.length < MAKS_PAKET
          ? <button type="button" onClick={() => setModal({ jenis: 'isi', paket: null })} className={`${TOMBOL.sekunder} mt-2 w-full border-dashed`}><Plus size={16} aria-hidden /> Tambah Paket Baru</button>
          : <p className="mt-2 text-xs text-muted">Sudah {MAKS_PAKET} paket, jumlah terbanyak untuk satu masjid.</p>}
        {!dibuka && <p className="mt-2 text-xs text-muted">Konfigurasi paket tersimpan — tidak tampil ke jamaah selama pendaftaran ditutup.</p>}
      </div>
      {paketAktif === 0 && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-(--proses-line) bg-(--proses-soft) px-3.5 py-3 text-sm font-semibold text-(--proses)">
          <TriangleAlert size={18} aria-hidden className="mt-px flex-shrink-0" /> {PERINGATAN}
        </p>
      )}
      <p className="mt-4 border-t border-line pt-4 text-xs text-muted">Saklar dan paket di atas langsung tersimpan. Isian di bawah baru berlaku setelah Anda menekan Simpan.</p>

      <form className="mt-4 space-y-5" onSubmit={(e) => { e.preventDefault(); simpan() }}>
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
          <AreaTeks label="Info Porsi" rows={3} maxLength={2000} petunjuk="Juga tampil sebagai jatah pada paket sapi yang Jatah Daging-nya kosong." placeholder="Bagian daging untuk pengqurban dan prioritas pembagian" {...teks('info_porsi')} />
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
          <button type="submit" disabled={menyimpan} className={`${TOMBOL.utama} w-full sm:w-auto`}>{menyimpan ? 'Menyimpan...' : 'Simpan Pengaturan Pendaftaran'}</button>
        </div>
      </form>

      {modal?.jenis === 'isi' && (
        <ModalPaket awal={modal.paket} paket={paket} onKotor={setPaketKotor} onClose={() => setModal(null)} onSimpan={(p) => {
          setPaket((l) => l.some((x) => x.id === p.id) ? l.map((x) => x.id === p.id ? p : x) : [...l, p].sort((a, b) => a.kode_huruf.localeCompare(b.kode_huruf)))
          setModal(null)
          router.refresh()
        }} />
      )}
      {modal?.jenis === 'hapus' && (
        <Modal judul="Hapus Paket Ini?" onClose={() => setModal(null)}
          kaki={<>
            <button type="button" onClick={() => setModal(null)} className={TOMBOL.sekunder}>Batal</button>
            <button type="button" onClick={() => hapus(modal.paket)} disabled={menghapus} className={TOMBOL.bahaya}>{menghapus ? 'Menghapus...' : 'Ya, Hapus'}</button>
          </>}>
          <p className="break-words text-sm">Paket <strong>Tipe {modal.paket.kode_huruf}, {modal.paket.nama}</strong> dihapus dari pilihan. Belum ada hewan atau pendaftaran yang memakainya.</p>
        </Modal>
      )}
    </section>
  )
}

export function Saklar({ label, aktif, teks, utama, netral, terkunci, proses, onUbah }: {
  label: React.ReactNode; aktif: boolean; teks: [string, string]; utama?: boolean; netral?: boolean; terkunci: boolean; proses: boolean; onUbah: (tombol: HTMLButtonElement) => void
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
