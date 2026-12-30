'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { AlertTriangle, CheckCircle2, Tag, XCircle } from 'lucide-react'
import type { Penerimaan, StatusHewan, StatusPenerimaan, SumberHewan } from '@/types'
import { PENERIMAAN_CONFIG } from '@/lib/statusLabels'
import { bisaCheckIn, cocokPenerimaan, type FilterPenerimaan } from '@/lib/lapangan'
import { pesanError } from '@/lib/errors'
import Modal from '@/components/ui/Modal'
import { AreaTeks, BarisChip, Isian } from '@/components/ui/kontrol'
import { LABEL, LENCANA, TOMBOL } from '@/components/ui/gaya'

type HewanCheckIn = Penerimaan & { id: string; kode_resi: string; status: StatusHewan }

const PILIHAN: { key: FilterPenerimaan; label: string }[] = [
  { key: 'SEMUA', label: 'Semua Penerimaan' },
  { key: 'BELUM_TIBA', label: 'Belum Check-In' },
  { key: 'PERLU_KONFIRMASI', label: 'Perlu Konfirmasi' },
  { key: 'SALAH_ALAMAT', label: 'Salah Alamat' },
  { key: 'TANPA_NAMETAG', label: 'Tanpa Nametag' },
]

/** Hanya tampil selama masih ada hewan yang menunggu atau bermasalah di penerimaan. */
export function PilihPenerimaan({ daftar, nilai, onPilih }: {
  daftar: HewanCheckIn[]; nilai: FilterPenerimaan; onPilih: (f: FilterPenerimaan) => void
}) {
  const pilihan = PILIHAN.map((p) => ({ ...p, jumlah: daftar.filter((h) => cocokPenerimaan(h, p.key)).length }))
    .filter((p) => p.key === 'SEMUA' || p.key === nilai || p.jumlah > 0)
  if (pilihan.length === 1) return null
  return <BarisChip label="Penerimaan hewan" nilai={nilai} onPilih={onPilih} pilihan={pilihan} />
}

export function LencanaPenerimaan({ hewan }: { hewan: Penerimaan }) {
  const { status_penerimaan: s, nametag_terpasang } = hewan
  const masalah = s === 'PERLU_KONFIRMASI' || s === 'SALAH_ALAMAT'
  if (!masalah && !nametag_terpasang) return null
  const nada = PENERIMAAN_CONFIG[s]
  return (
    <span className="flex flex-wrap gap-1.5">
      {masalah && (
        <span className={LENCANA} style={{ background: nada.bg, color: nada.color, borderColor: nada.border }}>
          <AlertTriangle size={12} aria-hidden /> {nada.label}
        </span>
      )}
      {nametag_terpasang && (
        <span className={`${LENCANA} border-primary-line bg-primary-soft text-primary-text`}><Tag size={12} aria-hidden /> Nametag Terpasang</span>
      )}
    </span>
  )
}

export function CheckInModal<H extends HewanCheckIn>({ hewan, onClose, onSimpan }: {
  hewan: H; onClose: () => void; onSimpan: (h: H) => void
}) {
  const router = useRouter()
  const [form, setForm] = useState({
    sumber_hewan: hewan.sumber_hewan,
    nama_pengirim: hewan.nama_pengirim ?? '',
    no_hp_pengirim: hewan.no_hp_pengirim ?? '',
    ciri_fisik: hewan.ciri_fisik ?? '',
    nametag_terpasang: hewan.nametag_terpasang,
  })
  const [menyimpan, setMenyimpan] = useState<StatusPenerimaan | null>(null)

  async function simpan(status_penerimaan: StatusPenerimaan) {
    setMenyimpan(status_penerimaan)
    try {
      const res = await fetch('/api/hewan/penerimaan', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, id_hewan: hewan.id, status_penerimaan, penerimaan_sebelum: hewan.status_penerimaan }),
      })
      const data = await res.json()
      if (res.ok) {
        onSimpan({ ...hewan, ...data.hewan })
        toast.success(`${hewan.kode_resi}: ${PENERIMAAN_CONFIG[status_penerimaan].label}`)
        onClose()
      } else {
        toast.error(data.error)
        // Sudah berubah di server: isian ini tidak bisa disimpan lagi
        if (res.status === 409) onClose()
      }
      if (res.ok || res.status === 409) router.refresh()
    } catch (e) {
      toast.error(pesanError(e, 'Gagal menyimpan check-in'))
    } finally {
      setMenyimpan(null)
    }
  }

  const tombol = (s: StatusPenerimaan, gaya: string, isi: React.ReactNode) => (
    <button type="button" disabled={menyimpan !== null} onClick={() => simpan(s)} className={gaya}>
      {menyimpan === s ? 'Menyimpan...' : isi}
    </button>
  )
  const sekarang = PENERIMAAN_CONFIG[hewan.status_penerimaan].label

  return (
    <Modal kunci judul={`Check-In ${hewan.kode_resi}`} onClose={onClose}
      keterangan={hewan.diterima_oleh ? `${sekarang}, diterima ${hewan.diterima_oleh}` : sekarang}
      kaki={
        <div className="space-y-2">
          {tombol('TERVERIFIKASI', `${TOMBOL.utama} w-full`, <><CheckCircle2 size={17} aria-hidden /> Konfirmasi Tiba &amp; Cocok</>)}
          <div className="grid grid-cols-2 gap-2">
            {tombol('PERLU_KONFIRMASI', `${TOMBOL.peringatan} px-2`, <>Perlu Konfirmasi</>)}
            {tombol('SALAH_ALAMAT', `${TOMBOL.bahayaLembut} px-2`, <><XCircle size={16} aria-hidden /> Salah Alamat</>)}
          </div>
        </div>
      }>
      <div className="space-y-3">
        <div role="group" aria-label="Sumber hewan" className="grid grid-cols-2 gap-2">
          {([['PEDAGANG', 'Pedagang'], ['BAWA_SENDIRI', 'Bawa Sendiri']] as [SumberHewan, string][]).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={form.sumber_hewan === key}
              onClick={() => setForm((p) => ({ ...p, sumber_hewan: p.sumber_hewan === key ? null : key }))}
              className={`min-h-11 cursor-pointer rounded-xl border px-3 text-sm font-semibold ${form.sumber_hewan === key
                ? 'border-primary-line bg-primary-soft text-primary-text' : 'border-line-strong bg-surface text-body hover:bg-surface-2'}`}>
              {label}
            </button>
          ))}
        </div>
        <label htmlFor="checkin-nametag" className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3.5 text-sm font-bold ${form.nametag_terpasang
          ? 'border-primary-line bg-primary-soft text-primary-text' : 'border-line-strong bg-surface text-body'}`}>
          <input id="checkin-nametag" type="checkbox" checked={form.nametag_terpasang} className="h-6 w-6 cursor-pointer accent-(--primary-solid)"
            onChange={(e) => setForm((p) => ({ ...p, nametag_terpasang: e.target.checked }))} />
          Nametag Fisik Terpasang
        </label>
        <p className={`${LABEL} !mb-0 pt-1 text-xs`}>Data pengirim (opsional)</p>
        <Isian label="Nama Pengirim" maxLength={255} value={form.nama_pengirim} onChange={(e) => setForm((p) => ({ ...p, nama_pengirim: e.target.value }))} />
        <Isian label="No. HP Pengirim" type="tel" placeholder="08xxxxxxxxxx" value={form.no_hp_pengirim}
          onChange={(e) => setForm((p) => ({ ...p, no_hp_pengirim: e.target.value }))} />
        <AreaTeks label="Ciri Fisik" maxLength={1000} placeholder="Misalnya: putih, tanduk kiri patah" value={form.ciri_fisik}
          onChange={(e) => setForm((p) => ({ ...p, ciri_fisik: e.target.value }))} />
      </div>
    </Modal>
  )
}

/** Tombol check-in hanya untuk petugas yang boleh menulis dan hewan yang belum masuk antrean sembelih. */
export const bolehCheckIn = (izin: { data_hewan: string; status: string }, s: StatusHewan) =>
  (izin.data_hewan === 'full' || izin.status === 'full') && bisaCheckIn(s)
