'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import Modal from '@/components/ui/Modal'
import { PilihSatu } from '@/components/ui/kontrol'
import { TOMBOL } from '@/components/ui/gaya'
import { pesanError } from '@/lib/errors'
import type { BarisAntrean, RingkasanKuota } from '@/lib/permintaan'

async function minta(alamat: string, metode = 'GET', isi?: object) {
  const res = await fetch(alamat, isi && { method: metode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(isi) })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error)
  return data
}

/** Kuota tiap bagian di seluruh sapi paket masjid, antrean cadangannya, dan pembagian sisa stok. */
export default function PanelKuota({ bisaUbah, onBerubah, onClose }: { bisaUbah: boolean; onBerubah: () => void; onClose: () => void }) {
  const [data, setData] = useState<RingkasanKuota | null>(null)
  const [galat, setGalat] = useState('')
  const [donor, setDonor] = useState<'penuh' | 'semua'>('penuh')
  const [proses, setProses] = useState(false)

  useEffect(() => {
    minta('/api/permintaan/ringkasan').then(setData).catch((e) => setGalat(pesanError(e, 'Gagal memuat kuota')))
  }, [])

  async function jalankan(tugas: () => Promise<string>) {
    setProses(true)
    try {
      toast.success(await tugas())
      setData(await minta('/api/permintaan/ringkasan'))
      onBerubah()
    } catch (e) { toast.error(pesanError(e, 'Gagal menyimpan')) } finally { setProses(false) }
  }
  const alokasikan = () => jalankan(async () => {
    const h = await minta('/api/permintaan/alokasi-surplus', 'POST', { hanya_sapi_penuh: donor === 'penuh' })
    return h.terpenuhi_count ? `${h.terpenuhi_count} permintaan mendapat bagian, ${h.masih_cadangan_count} masih antre` : 'Belum ada sisa stok yang cocok untuk antrean ini'
  })
  const ubah = (b: BarisAntrean, aksi: 'batalkan' | 'batalkan_surplus') => jalankan(async () => {
    await minta(`/api/permintaan/${b.id}`, 'PATCH', { aksi })
    return aksi === 'batalkan' ? `Permintaan ${b.label} dari ${b.nama} dibatalkan` : `${b.label} untuk ${b.nama} dikembalikan ke antrean`
  })

  const daftar = (judul: string, isi: BarisAntrean[], aksi: 'batalkan' | 'batalkan_surplus', tombol: string) => isi.length > 0 && (
    <section>
      <h3 className="mb-2 text-sm font-bold text-heading">{judul} ({isi.length})</h3>
      <ol className="space-y-1.5">
        {isi.map((b) => (
          <li key={b.id} className="flex items-center gap-2 rounded-xl border border-line py-1 pl-3 pr-1 text-sm">
            <p className="min-w-0 flex-1 break-words py-1.5 text-body">
              <strong className="text-heading">{b.label}{b.nomor && ` #${b.nomor}`}</strong> · {b.nama} <span className="whitespace-nowrap font-mono text-xs">({b.kode_jamaah ?? b.hewan})</span>
              {b.sumber && <span className="block text-xs font-semibold text-(--titip)">Diambil dari {b.sumber}</span>}
            </p>
            {bisaUbah && <button type="button" disabled={proses} onClick={() => ubah(b, aksi)} className={`${TOMBOL.sekunder} px-3`}>{tombol}<span className="sr-only"> {b.label} {b.nama}</span></button>}
          </li>
        ))}
      </ol>
    </section>
  )

  return (
    <Modal judul="Kuota & Antrean Permintaan" keterangan="Seluruh sapi paket masjid (patungan) di periode aktif. Sapi titipan tidak pernah diambil bagiannya." lebar="max-w-xl" onClose={onClose}
      kaki={bisaUbah && data && data.antrean.length > 0 ? (
        <button type="button" onClick={alokasikan} disabled={proses} className={TOMBOL.utama}>{proses ? 'Menyimpan...' : 'Alokasikan Cadangan dari Sisa Stok'}</button>
      ) : undefined}>
      {galat ? <p role="alert" className="py-8 text-center text-sm font-semibold text-gagal">{galat}</p>
        : !data ? <p role="status" className="py-8 text-center text-sm text-muted">Memuat...</p> : (
        <div className="space-y-4">
          <ul className="grid gap-2 sm:grid-cols-2">
            {data.item.map((i) => {
              const terpakai = i.terkonfirmasi + i.surplus
              return (
                <li key={i.kode} className="rounded-xl border border-line px-3 py-2.5 text-sm">
                  <p className="flex items-baseline justify-between gap-2 font-bold text-heading"><span className="min-w-0 break-words">{i.label}</span><span className="whitespace-nowrap">{terpakai} / {i.kapasitas}</span></p>
                  <div aria-hidden className="my-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${i.kapasitas ? Math.min(100, (terpakai / i.kapasitas) * 100) : 0}%` }} />
                  </div>
                  <p className="text-xs text-body">
                    Cadangan <strong className={i.cadangan ? 'text-(--proses)' : ''}>{i.cadangan}</strong> · Dari surplus <strong>{i.surplus}</strong> · Sisa stok <strong>{i.sisa_stok}</strong> ({i.sisa_stok_penuh} dari sapi 7/7)
                  </p>
                </li>
              )
            })}
          </ul>
          {data.item.length === 0 && <p className="text-sm text-muted">Katalog belum punya bagian berkuota.</p>}
          {bisaUbah && data.antrean.length > 0 && (
            <div>
              <PilihSatu label="Ambil sisa stok dari" nilai={donor} onPilih={setDonor}
                pilihan={[{ key: 'penuh', label: 'Hanya Sapi 7/7 Penuh' }, { key: 'semua', label: 'Semua Sapi Masjid Aktif' }]} />
              <p className="mt-1 text-xs text-muted">{donor === 'penuh'
                ? 'Aman selama pendaftaran masih dibuka: sapi yang belum penuh tidak disentuh.'
                : 'Pakai setelah pendaftaran ditutup. Jamaah yang masuk belakangan bisa kehabisan bagian.'}</p>
            </div>
          )}
          {data.antrean.length === 0 && <p className="text-sm text-muted">Tidak ada antrean cadangan.</p>}
          {daftar('Antrean Cadangan', data.antrean, 'batalkan', 'Batalkan')}
          {daftar('Terpenuhi dari Sapi Lain', data.surplus, 'batalkan_surplus', 'Kembalikan')}
        </div>
      )}
    </Modal>
  )
}
