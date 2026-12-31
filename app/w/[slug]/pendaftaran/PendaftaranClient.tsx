'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Check, ImageIcon, MapPin, Phone, Truck, X } from 'lucide-react'
import { toast } from 'sonner'
import { useWorkspace } from '@/context/WorkspaceContext'
import Modal from '@/components/ui/Modal'
import { AreaTeks, BarisChip, IsianRupiah, PilihPaket, PilihSatu } from '@/components/ui/kontrol'
import { TombolSesuai } from '@/components/dashboard/Bayar'
import { useKabarWa, type Kabar } from '@/components/dashboard/KabarWa'
import { JUDUL, KARTU, LENCANA, TOMBOL } from '@/components/ui/gaya'
import { pesanError } from '@/lib/errors'
import { cocokPaket } from '@/lib/lapangan'
import { galatBayar, jumlahPenanggung, labelRombongan, nominalAwal, rincianTagihan, rupiah, tagihanTersimpan, totalTagihan } from '@/lib/pendaftaran'
import { METODE_AMBIL } from '@/lib/statusLabels'
import { formatTanggal } from '@/lib/utils'
import type { Paket, PendaftaranMasuk, PengaturanDaftar, StatusBayar, StatusPendaftaran } from '@/types'

interface SlotHewan { id: string; kode_resi: string; id_paket: string; sisa: number }

const TAB: { key: StatusPendaftaran; label: string }[] = [
  { key: 'MENUNGGU', label: 'Menunggu' }, { key: 'DISETUJUI', label: 'Disetujui' }, { key: 'DITOLAK', label: 'Ditolak' },
]
const KOSONG: Record<StatusPendaftaran, string> = {
  MENUNGGU: 'Tidak ada pendaftaran yang menunggu.', DISETUJUI: 'Belum ada yang disetujui.', DITOLAK: 'Belum ada yang ditolak.',
}

/** Kirim aksi verifikasi; galat dari server dilempar sebagai pesan siap tampil. */
async function kirimAksi(alamat: string, isi: object) {
  const res = await fetch(alamat, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(isi) })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error)
  return data
}

export default function PendaftaranClient({ paket, menunggu, slotHewan, pengaturan, isSuperAdmin }: {
  paket: Paket[]; menunggu: PendaftaranMasuk[]; slotHewan: SlotHewan[]; pengaturan: PengaturanDaftar; isSuperAdmin: boolean
}) {
  const router = useRouter()
  const { slug, permissions } = useWorkspace()
  const { catat, panel: panelWa } = useKabarWa()
  const [tab, setTab] = useState<StatusPendaftaran>('MENUNGGU')
  const [riwayat, setRiwayat] = useState<PendaftaranMasuk[] | null>(null)
  const [modal, setModal] = useState<{ jenis: 'bukti' | 'setujui' | 'tolak'; data: PendaftaranMasuk } | null>(null)
  const [idPaket, setIdPaket] = useState('SEMUA')
  const setab = tab === 'MENUNGGU' ? menunggu : riwayat
  const daftar = setab && setab.filter((d) => cocokPaket(d, idPaket))
  const paketDari = (d: PendaftaranMasuk) => paket.find((p) => p.id === d.id_paket)!

  async function bukaTab(t: StatusPendaftaran) {
    setTab(t)
    setIdPaket('SEMUA')
    if (t === 'MENUNGGU') { router.refresh(); return }
    setRiwayat(null)
    try {
      const res = await fetch(`/api/pendaftaran?status=${t}`)
      const hasil = await res.json()
      if (!res.ok) throw new Error(hasil.error)
      setRiwayat(hasil.data.reverse()) // terbaru di atas
    } catch (e) {
      toast.error(pesanError(e, 'Gagal memuat riwayat'))
      setTab('MENUNGGU')
    }
  }
  const tutup = () => setModal(null)
  const selesai = () => { setModal(null); router.refresh() }

  return (
    <div className="animate-slide-up space-y-3">
      <h1 className={JUDUL}>Pendaftaran Masuk</h1>
      <p className={`${KARTU} px-4 py-3 text-sm text-body`}>
        Pendaftaran online sedang <strong className={pengaturan.pendaftaran_dibuka ? 'text-primary-text' : 'text-heading'}>{pengaturan.pendaftaran_dibuka ? 'dibuka' : 'ditutup'}</strong>.
        {isSuperAdmin && <> <Link href={`/w/${slug}/pengaturan?tab=pendaftaran`} className="inline-flex min-h-11 items-center font-semibold text-primary-text underline">Atur pendaftaran</Link></>}
      </p>
      {panelWa}
      <BarisChip label="Status pendaftaran" nilai={tab} onPilih={bukaTab}
        pilihan={TAB.map((t) => t.key === 'MENUNGGU' ? { ...t, jumlah: menunggu.length } : t)} />
      {!!setab?.length && <PilihPaket paket={paket} hewan={setab} nilai={idPaket} onPilih={setIdPaket} />}

      {!daftar ? <p role="status" className="py-10 text-center text-sm text-muted">Memuat...</p>
        : daftar.length === 0 ? <p className={`${KARTU} px-4 py-10 text-center text-sm text-muted`}>{setab?.length ? 'Tidak ada pendaftaran untuk paket ini.' : KOSONG[tab]}</p>
        : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {daftar.map((d) => <KartuPendaftaran key={d.id} d={d} paket={paketDari(d)} pengaturan={pengaturan} bisaUbah={permissions.data_hewan === 'full'} onBuka={(jenis) => setModal({ jenis, data: d })} />)}
          </ul>
        )}

      {modal?.jenis === 'bukti' && <ModalBukti d={modal.data} onClose={tutup} />}
      {modal?.jenis === 'tolak' && <ModalTolak d={modal.data} onClose={tutup} onSelesai={selesai} />}
      {modal?.jenis === 'setujui' && (
        <ModalSetujui d={modal.data} paket={paketDari(modal.data)} onClose={tutup} onSelesai={selesai} onKabar={catat}
          slot={slotHewan.filter((h) => h.id_paket === modal.data.id_paket && h.sisa >= modal.data.jumlah_slot)} />
      )}
    </div>
  )
}

function KartuPendaftaran({ d, paket, pengaturan, bisaUbah, onBuka }: {
  d: PendaftaranMasuk; paket: Paket; pengaturan: PengaturanDaftar; bisaUbah: boolean; onBuka: (jenis: 'bukti' | 'setujui' | 'tolak') => void
}) {
  const transfer = d.bukti_bayar_path ? 'Ada Bukti'
    : d.sudah_transfer ? 'Transfer Tanpa Foto' // foto dihapus saat ditolak, atau data lama
    : tagihanTersimpan(paket, d) === 0 ? 'Tanpa Biaya' : 'Belum Transfer'
  return (
    <li className={`${KARTU} flex flex-col gap-3 p-4`}>
      <div className="flex-1 space-y-1 text-sm">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <h2 className="min-w-0 break-words text-base font-bold text-heading">{d.nama_lengkap}</h2>
          <span className="flex flex-wrap gap-1.5">
            <span className={`${LENCANA} border-primary-line bg-primary-soft text-primary-text`}>{labelRombongan(d)}</span>
            <span className={`${LENCANA} ${transfer === 'Belum Transfer' ? 'border-(--proses-line) bg-(--proses-soft) text-(--proses)' : 'border-line-strong bg-surface text-body'}`}>{transfer}</span>
          </span>
        </div>
        <p className="text-xs text-muted"><span className="font-mono">{d.kode_pendaftaran}</span> · {formatTanggal(d.created_at)}</p>
        <p className="break-words text-body">{d.nama_paket_snapshot}</p>
        <p className="text-body">Pengqurban:</p>
        <ol className="list-decimal pl-5 font-semibold text-heading">
          {d.daftar_pengqurban.map((p, i) => <li key={i} className="break-words">{p.atas_nama}{!!p.permintaan_kode?.length && <span className="font-semibold text-(--proses)"> ({p.permintaan_kode.map((k) => pengaturan.katalog_permintaan.find((i) => i.kode === k)?.label ?? k).join(', ')})</span>}</li>)}
        </ol>
        {d.sudah_transfer && <p className="text-body">Mengaku transfer: <strong className="text-heading">{rupiah(d.nominal_transfer)}</strong></p>}
        <p className="flex items-center gap-1.5 text-body"><Phone size={14} aria-hidden className="flex-shrink-0 text-muted" /> {d.no_hp}</p>
        <p className="flex items-start gap-1.5 text-body"><MapPin size={14} aria-hidden className="mt-0.5 flex-shrink-0 text-muted" />
          <span className="min-w-0 break-words">{METODE_AMBIL[d.metode_ambil].label}{d.alamat_lengkap && `, ${d.alamat_lengkap}`}</span></p>
        {d.sumber_hewan && (
          <p className="flex items-start gap-1.5 text-body"><Truck size={14} aria-hidden className="mt-0.5 flex-shrink-0 text-muted" />
            <span className="min-w-0 break-words">{d.sumber_hewan === 'PEDAGANG' ? 'Dikirim pedagang' : 'Hewan dibawa sendiri'}{[d.nama_pengirim, d.no_hp_pengirim].filter(Boolean).map((t) => `, ${t}`)}</span></p>
        )}
        {d.catatan_khusus && <p className="break-words font-semibold text-(--proses)">Permintaan: {d.catatan_khusus}</p>}
        {d.status !== 'MENUNGGU' && (
          <p className="text-muted">{d.status === 'DISETUJUI' ? 'Disetujui' : 'Ditolak'} oleh {d.diproses_nama ?? '-'}{d.diproses_pada && `, ${formatTanggal(d.diproses_pada)}`}</p>
        )}
        {d.alasan_tolak && <p className="break-words font-semibold text-gagal">Alasan: {d.alasan_tolak}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {d.bukti_bayar_path && <button type="button" onClick={() => onBuka('bukti')} className={`${TOMBOL.sekunder} flex-auto px-3`}><ImageIcon size={16} aria-hidden /> Lihat Bukti Transfer</button>}
        {bisaUbah && d.status === 'MENUNGGU' && <>
          <button type="button" onClick={() => onBuka('tolak')} className={`${TOMBOL.bahayaLembut} px-3`}><X size={16} aria-hidden /> Tolak<span className="sr-only"> {d.nama_lengkap}</span></button>
          <button type="button" onClick={() => onBuka('setujui')} className={`${TOMBOL.utama} flex-auto px-3`}><Check size={16} aria-hidden /> Setujui &amp; Tempatkan<span className="sr-only"> {d.nama_lengkap}</span></button>
        </>}
      </div>
    </li>
  )
}

function ModalBukti({ d, onClose }: { d: PendaftaranMasuk; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null)
  const [galat, setGalat] = useState('')
  // Tautan berlaku 5 menit, jadi diminta tiap kali modal dibuka
  useEffect(() => {
    fetch(`/api/pendaftaran/${d.id}/bukti`)
      .then(async (res) => {
        const data = await res.json()
        if (!res.ok) throw new Error(data.error)
        setUrl(data.url)
      })
      .catch((e) => setGalat(pesanError(e, 'Foto gagal dimuat')))
  }, [d.id])
  return (
    <Modal judul="Bukti Transfer" keterangan={`${d.nama_lengkap} · ${d.nominal_transfer > 0 ? rupiah(d.nominal_transfer) : 'tanpa nominal'}`} lebar="max-w-lg" onClose={onClose}>
      {galat ? <p role="alert" className="py-8 text-center text-sm font-semibold text-gagal">{galat}</p>
        : !url ? <p role="status" className="py-8 text-center text-sm text-muted">Memuat foto...</p>
        : <>
          {/* eslint-disable-next-line @next/next/no-img-element -- signed URL sementara tidak boleh masuk cache optimasi gambar */}
          <img src={url} alt={`Bukti transfer ${d.nama_lengkap}`} onError={() => setGalat('Foto gagal dimuat. Tutup lalu buka lagi.')} className="mx-auto max-h-[70dvh] rounded-xl border border-line" />
          <p className="mt-3 text-center text-xs text-muted">Cocokkan dengan mutasi rekening sebelum menyetujui.</p>
        </>}
    </Modal>
  )
}

function ModalSetujui({ d, paket, slot, onClose, onSelesai, onKabar }: {
  d: PendaftaranMasuk; paket: Paket; slot: SlotHewan[]; onClose: () => void; onSelesai: () => void; onKabar: (kabar: Kabar[]) => void
}) {
  const [tujuan, setTujuan] = useState(slot[0]?.id ?? '')
  const [kirimWa, setKirimWa] = useState(false)
  const [menyimpan, setMenyimpan] = useState(false)
  const total = tagihanTersimpan(paket, d)
  const hargaBerubah = total !== totalTagihan(paket, d.jumlah_slot)
  const patungan = paket.pola_paket === 'SAPI_MASJID'
  // Saran dari pengakuan pendaftar. Setelah itu status hanya berubah bila bendahara memilihnya.
  const [statusBayar, setStatusBayar] = useState<StatusBayar>(
    total === 0 ? 'LUNAS' : !d.sudah_transfer ? 'BELUM_BAYAR' : total !== null && d.nominal_transfer >= total ? 'LUNAS' : 'DP')
  const [nominal, setNominal] = useState<number | null>(total === 0 || !d.sudah_transfer ? 0 : d.nominal_transfer || null)
  const galat = galatBayar(statusBayar, nominal, total, jumlahPenanggung(paket, d.jumlah_slot))

  async function setujui() {
    setMenyimpan(true)
    try {
      const hasil = await kirimAksi(`/api/pendaftaran/${d.id}/setujui`, {
        mode_penempatan: tujuan ? 'EKSISTING' : 'BARU', id_hewan_target: tujuan || null,
        status_bayar: statusBayar, nominal_terbayar: nominal ?? 0, kirim_wa: kirimWa,
      })
      const kode = [...new Set(hasil.jamaah.map((j: { kode_resi: string }) => j.kode_resi))].join(', ')
      toast.success(`${d.nama_lengkap}: ${d.jumlah_slot} nama masuk ke ${kode}`, { duration: 8000 })
      if (hasil.wa) onKabar([{ label: d.nama_lengkap, wa: hasil.wa, ulang: { jenis: 'PENDAFTARAN', id: d.id } }])
      onSelesai()
    } catch (e) {
      toast.error(pesanError(e, 'Gagal menyetujui'))
      setMenyimpan(false)
    }
  }

  return (
    <Modal kunci judul="Setujui & Tempatkan" keterangan={`${d.nama_lengkap} · ${labelRombongan(d)}`} onClose={onClose}
      kaki={<>
        <button type="button" onClick={onClose} className={TOMBOL.sekunder}>Batal</button>
        <button type="button" onClick={setujui} disabled={menyimpan || !!galat} className={TOMBOL.utama}>{menyimpan ? 'Menyimpan...' : 'Setujui'}</button>
      </>}>
      <div className="space-y-4">
        {!patungan ? (
          <p className="rounded-xl border border-primary-line bg-primary-soft px-3.5 py-3 text-sm font-bold text-primary-text">
            {paket.jenis_hewan === 'SAPI' ? `Otomatis Buat 1 Sapi Tipe ${paket.kode_huruf} Baru (Penitipan)` : `Otomatis Buat ${d.jumlah_slot} Ekor Kambing Tipe ${paket.kode_huruf} Baru`}
          </p>
        ) : <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-body">Tempatkan {d.jumlah_slot} orang di</legend>
          <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
            {[...slot.map((h) => ({ id: h.id, nama: h.kode_resi, info: `sisa ${h.sisa} slot` })), { id: '', nama: `Buat 1 Sapi Tipe ${paket.kode_huruf} Baru`, info: 'nomor otomatis' }].map((h) => (
              <label key={h.id} htmlFor={`tujuan-${h.id}`}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-line-strong bg-surface px-3.5 text-sm text-body has-checked:border-primary-line has-checked:bg-primary-soft has-checked:text-primary-text">
                <input id={`tujuan-${h.id}`} type="radio" name="tujuan" checked={tujuan === h.id} onChange={() => setTujuan(h.id)} className="h-5 w-5 flex-shrink-0 accent-(--primary-solid)" />
                <span className="flex-1 font-bold">{h.nama}</span><span className="text-xs">{h.info}</span>
              </label>
            ))}
          </div>
        </fieldset>}
        <p className="text-sm text-body">Tagihan: <strong className="text-heading">{total === null ? 'harga belum diatur' : hargaBerubah ? `${rupiah(total)} (harga saat mendaftar)` : rincianTagihan(paket, d.jumlah_slot)}</strong></p>
        <PilihSatu label="Status Bayar" nilai={statusBayar} onPilih={(s) => { setStatusBayar(s); setNominal(nominalAwal(s, total, d.nominal_transfer)) }}
          pilihan={total === 0 ? [{ key: 'LUNAS', label: 'Lunas' }] : [{ key: 'LUNAS', label: 'Lunas' }, { key: 'DP', label: 'DP' }, { key: 'BELUM_BAYAR', label: 'Belum Bayar' }]} />
        <IsianRupiah label="Uang yang Diterima untuk Seluruh Nama (Rp)" nilai={nominal} onUbah={setNominal} placeholder="0" galat={galat} disabled={total === 0 || statusBayar === 'BELUM_BAYAR'}
          petunjuk={total === 0 ? 'Paket ini tanpa biaya.' : statusBayar === 'BELUM_BAYAR' ? 'Pilih DP atau Lunas untuk mengisi.' : 'Sesuaikan dengan mutasi rekening.'} />
        {statusBayar === 'LUNAS' && total !== null && (nominal ?? 0) < total && <TombolSesuai onClick={() => setNominal(total)} />}
        <label htmlFor="kirim-wa" className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold text-body">
          <input id="kirim-wa" type="checkbox" checked={kirimWa} onChange={(e) => setKirimWa(e.target.checked)} className="h-5 w-5 flex-shrink-0 accent-(--primary-solid)" />
          Kirim WhatsApp konfirmasi berisi kode lacak
        </label>
      </div>
    </Modal>
  )
}

function ModalTolak({ d, onClose, onSelesai }: { d: PendaftaranMasuk; onClose: () => void; onSelesai: () => void }) {
  const [alasan, setAlasan] = useState('')
  const [menyimpan, setMenyimpan] = useState(false)
  async function tolak() {
    if (alasan.trim().length < 3) { toast.error('Tulis alasan penolakan'); return }
    setMenyimpan(true)
    try {
      await kirimAksi(`/api/pendaftaran/${d.id}/tolak`, { alasan_tolak: alasan })
      toast.success(`Pendaftaran ${d.nama_lengkap} ditolak`)
      onSelesai()
    } catch (e) {
      toast.error(pesanError(e, 'Gagal menolak'))
      setMenyimpan(false)
    }
  }
  return (
    <Modal kunci judul="Tolak Pendaftaran" keterangan={`${d.nama_lengkap} · ${d.kode_pendaftaran}`} onClose={onClose}
      kaki={<>
        <button type="button" onClick={onClose} className={TOMBOL.sekunder}>Batal</button>
        <button type="button" onClick={tolak} disabled={menyimpan} className={TOMBOL.bahaya}>{menyimpan ? 'Menyimpan...' : 'Tolak'}</button>
      </>}>
      <AreaTeks label="Alasan Penolakan *" rows={3} maxLength={500} value={alasan} onChange={(e) => setAlasan(e.target.value)} placeholder="Bukti transfer tidak terbaca" />
      <p className="mt-2 text-sm text-muted">Alasan tersimpan untuk panitia{d.bukti_bayar_path && ', dan foto bukti transfernya dihapus'}. Kabari pendaftar di nomor {d.no_hp}.</p>
    </Modal>
  )
}
