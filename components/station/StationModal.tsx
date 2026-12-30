'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { AlertTriangle, ArrowRight } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import { TOMBOL } from '@/components/ui/gaya'
import LencanaPermintaan from '@/components/permintaan/LencanaPermintaan'
import { LencanaMetode } from './bagian'
import { tandaiKantong } from '@/lib/cariQr'
import { pesanError } from '@/lib/errors'
import { hitungKantong, nomorJamaah, statusBerikutnya } from '@/lib/lapangan'
import { BAGIAN_LABEL, STATUS_CONFIG } from '@/lib/statusLabels'
import { BAGIAN_HEWAN, type BagianHewan, type HewanStation, type JamaahQr, type StatusHewan } from '@/types'

const BARIS_CENTANG = 'flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2'
const nadaCentang = (ya: boolean) => ya ? 'border-primary-line bg-primary-soft' : 'border-line-strong bg-surface'
const KOTAK = 'h-6 w-6 flex-shrink-0 cursor-pointer accent-(--primary-solid)'

function PermintaanKhusus({ jamaah }: { jamaah: JamaahQr[] }) {
  const ada = jamaah.map((j, i) => ({ ...j, nomor: nomorJamaah(j, i) })).filter((j) => j.catatan_khusus || j.permintaan?.length)
  return (
    <section aria-labelledby="judul-permintaan">
      <h3 id="judul-permintaan" className="mb-2 text-sm font-bold text-heading">Permintaan Khusus Jamaah</h3>
      {ada.length === 0 ? <p className="text-sm text-muted">Tidak ada permintaan khusus.</p> : (
        <ul className="space-y-2">
          {ada.map((j) => (
            <li key={j.id} className="rounded-xl border border-line-strong px-3 py-2">
              <p className="break-words text-sm font-bold text-heading">#{j.nomor} {j.nama_lengkap}</p>
              <LencanaPermintaan daftar={j.permintaan} />
              {j.catatan_khusus && <p className="mt-1 break-words text-sm font-bold leading-snug text-(--proses)">Catatan: {j.catatan_khusus}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Satu layar per hewan yang isinya mengikuti tahap: Layar Marbot, checklist Pengulitan, atau checklist Packing. */
export default function StationModal({ awal, menyimpan, onLanjut, onClose }: {
  awal: HewanStation; menyimpan: boolean; onLanjut: (hewan: HewanStation, status: StatusHewan) => void; onClose: () => void
}) {
  const [bagian, setBagian] = useState(awal.bagian_terverifikasi)
  const [jamaah, setJamaah] = useState(awal.jamaah)
  // Yang sedang dikirim, supaya ketukan ganda tidak saling mendahului
  const [proses, setProses] = useState<Set<string>>(new Set())
  const [konfirmasi, setKonfirmasi] = useState(false)

  const { status } = awal
  const berikut = statusBerikutnya(status)
  const { terlabel, total } = hitungKantong(jamaah)
  const kurang = total - terlabel

  async function kirim(kunci: string, tugas: () => Promise<void>, gagal: () => void) {
    setProses((p) => new Set(p).add(kunci))
    try { await tugas() } catch (e) {
      gagal()
      toast.error(pesanError(e, 'Gagal menyimpan centang'))
    } finally {
      setProses((p) => { const n = new Set(p); n.delete(kunci); return n })
    }
  }

  function centangBagian(b: BagianHewan) {
    const nilai = !bagian[b]
    const pasang = (v: boolean) => setBagian((p) => ({ ...p, [b]: v }))
    pasang(nilai)
    void kirim(b, async () => {
      const res = await fetch('/api/hewan/bagian', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_hewan: awal.id, bagian: b, nilai }),
      })
      if (!res.ok) throw new Error((await res.json()).error)
    }, () => pasang(!nilai))
  }

  function centangKantong(j: JamaahQr) {
    const nilai = !j.sudah_dipacking
    const pasang = (baru: Partial<JamaahQr>) => setJamaah((p) => p.map((x) => x.id === j.id ? { ...x, ...baru } : x))
    pasang({ sudah_dipacking: nilai })
    setKonfirmasi(false)
    void kirim(j.id, async () => pasang((await tandaiKantong(j.id, nilai)).jamaah), () => pasang({ sudah_dipacking: !nilai }))
  }

  const tombolLanjut = (label: React.ReactNode, onClick: () => void) => (
    <button type="button" disabled={menyimpan || proses.size > 0} onClick={onClick} className={TOMBOL.utama}>{menyimpan ? 'Menyimpan...' : label}</button>
  )
  const lanjut = () => berikut && onLanjut(awal, berikut)

  if (status === 'PENGULITAN') return (
    <Modal judul={`${awal.kode_resi}: Pengulitan`} keterangan={`${BAGIAN_HEWAN.filter((b) => bagian[b]).length} dari 5 bagian sudah diberi tag`} lebar="max-w-2xl" onClose={onClose}
      kaki={tombolLanjut(<>Lanjut ke Pencacahan <ArrowRight size={16} aria-hidden /></>, lanjut)}>
      <div className="grid gap-5 sm:grid-cols-2">
        <fieldset>
          <legend className="mb-2 text-sm font-bold text-heading">Checklist 5 Bagian</legend>
          <div className="space-y-2">
            {BAGIAN_HEWAN.map((b) => (
              <label key={b} htmlFor={`bagian-${b}`} className={`${BARIS_CENTANG} ${nadaCentang(bagian[b])}`}>
                <input id={`bagian-${b}`} type="checkbox" checked={bagian[b]} disabled={proses.has(b)} onChange={() => centangBagian(b)} className={KOTAK} />
                <span className="text-base font-bold text-heading">{BAGIAN_LABEL[b]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="space-y-4">
          {!!awal.titipan?.length && (
            <section aria-labelledby="judul-titipan" className="rounded-xl border-2 border-(--titip-line) bg-(--titip-soft) px-3 py-2.5 text-(--titip)">
              <h3 id="judul-titipan" className="text-sm font-extrabold">Titipan Surplus untuk Sapi Lain:</h3>
              <ul className="mt-1 space-y-1">
                {awal.titipan.map((t) => <li key={t.id} className="break-words text-base font-bold leading-snug">1 {t.label_item} → {t.nama} ({t.kode_resi})</li>)}
              </ul>
            </section>
          )}
          <PermintaanKhusus jamaah={jamaah} />
        </div>
      </div>
    </Modal>
  )

  if (status === 'PACKING') return (
    <Modal judul={`${awal.kode_resi}: ${terlabel} / ${total} Kantong Terlabel`} keterangan="Centang setelah label menempel di kantong. Yang disedekahkan tidak dihitung." lebar="max-w-xl" onClose={onClose}
      kaki={konfirmasi ? <>
        <button type="button" onClick={() => setKonfirmasi(false)} className={TOMBOL.sekunder}>Periksa Lagi</button>
        {tombolLanjut('Tetap Lanjut', lanjut)}
      </> : tombolLanjut(<>Lanjut ke Siap Distribusi <ArrowRight size={16} aria-hidden /></>, () => kurang > 0 ? setKonfirmasi(true) : lanjut())}>
      {/* Menggantikan daftarnya, supaya peringatan terlihat walau daftar sedang digulir ke bawah */}
      {konfirmasi ? (
        <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-(--gagal-line) bg-gagal-soft px-3.5 py-3 text-sm font-semibold text-gagal">
          <AlertTriangle size={18} aria-hidden className="mt-0.5 flex-shrink-0" />
          <p className="min-w-0 break-words">
            {kurang} kantong belum terlabel: {jamaah.filter((j) => !j.sudah_dipacking && j.metode_ambil !== 'DISEDEKAHKAN').map((j) => j.nama_lengkap).join(', ')}. Bila tetap lanjut, kantong tidak bisa ditandai lagi dan jamaah dikirimi WhatsApp.
          </p>
        </div>
      ) : jamaah.length === 0 ? <p className="text-sm text-muted">Belum ada jamaah pada hewan ini.</p> : (
      <ul className="space-y-2">
        {jamaah.map((j, i) => (
          <li key={j.id}>
            <label htmlFor={`kantong-${j.id}`} className={`${BARIS_CENTANG} ${nadaCentang(j.sudah_dipacking)}`}>
              <input id={`kantong-${j.id}`} type="checkbox" checked={j.sudah_dipacking} disabled={proses.has(j.id)} onChange={() => centangKantong(j)} className={KOTAK} />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-bold text-heading">#{nomorJamaah(j, i)} {j.nama_lengkap}</span>
                <LencanaPermintaan daftar={j.permintaan} />
                {j.catatan_khusus && <span className="block break-words text-sm font-bold text-(--proses)">Catatan: {j.catatan_khusus}</span>}
              </span>
              <LencanaMetode metode={j.metode_ambil} />
            </label>
          </li>
        ))}
      </ul>
      )}
    </Modal>
  )

  const mulai = status === 'MENUNGGU_SEMBELIH' || status === 'DIPANGGIL'
  return (
    <Modal judul={mulai ? 'Layar Marbot' : STATUS_CONFIG[status].label} lebar="max-w-3xl" onClose={onClose}
      kaki={berikut && (
        <button type="button" disabled={menyimpan} onClick={() => onLanjut(awal, mulai ? 'SEDANG_DISEMBELIH' : berikut)} className={`${TOMBOL.utama} min-h-16 text-xl`}>
          {menyimpan ? 'Menyimpan...' : mulai ? 'Mulai Sembelih' : `Lanjut ke ${STATUS_CONFIG[berikut].labelShort}`}
        </button>
      )}>
      <p className="whitespace-nowrap text-center font-mono text-[clamp(2.75rem,15vw,7rem)] font-black leading-none tracking-tight text-heading">{awal.kode_resi}</p>
      <p className="mt-2 text-center text-lg font-bold text-body">{awal.jenis_hewan === 'SAPI' ? 'Sapi' : 'Kambing'}, atas nama {jamaah.length} orang</p>
      <ol className="mt-4 divide-y divide-line border-t border-line">
        {jamaah.map((j, i) => (
          <li key={j.id} className="flex items-baseline gap-3 py-2.5 text-heading">
            <span className="w-9 flex-shrink-0 text-right text-2xl font-black sm:text-3xl">{awal.jenis_hewan === 'SAPI' ? nomorJamaah(j, i) : i + 1}.</span>
            <span className="min-w-0 flex-1 break-words text-2xl font-extrabold leading-tight sm:text-3xl">
              {j.nama_lengkap}
              {j.atas_nama && <span className="block text-xl font-bold sm:text-2xl">a.n. {j.atas_nama}</span>}
            </span>
          </li>
        ))}
      </ol>
      {jamaah.length === 0 && <p className="py-6 text-center text-lg text-muted">Belum ada jamaah pada hewan ini.</p>}
      {mulai && <p className="mt-3 text-center text-xs text-muted">Menekan Mulai Sembelih mengirim WhatsApp ke jamaah yang punya nomor HP.</p>}
    </Modal>
  )
}
