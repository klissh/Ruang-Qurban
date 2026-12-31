'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { CheckCircle2, Copy, Hourglass, MessageCircle, Search } from 'lucide-react'
import { toast } from 'sonner'
import { salin } from '@/components/ui/kontrol'
import { KARTU, TOMBOL } from '@/components/ui/gaya'
import { WARNA_AKTIVITAS } from '@/components/permintaan/PilihPermintaan'
import { tautanWa } from '@/lib/lapangan'
import { isiNyata, jatahDaging, nomorRekening, rupiah } from '@/lib/pendaftaran'
import type { Pengajuan } from '@/lib/permintaan'
import type { InfoDaftar, JenisPilihan } from '@/types'

/** Jawaban POST /api/daftar/[slug], ditambah nama pendaftar dan status permintaan tiap nama dari formulir. */
export interface HasilDaftar {
  kode_pendaftaran: string; total_tagihan: number | null; jumlah_slot: number; jenis_pilihan: JenisPilihan
  daftar_pengqurban: string[]; sudah_transfer: boolean; pendaftar: string; permintaan: Pengajuan[][]
}

async function salinKe(teks: string, pesan: string) {
  if (await salin(teks)) toast.success(pesan)
}

export const infoPaket = (jenis: JenisPilihan, titipKambing: boolean) => ({
  SAPI_A: { judul: 'Sapi Tipe A', keterangan: 'Patungan 1/7 sapi masjid', satuan: 'orang', gratis: 'Tanpa biaya' },
  SAPI_B: { judul: 'Sapi Tipe B', keterangan: 'Titip sapi sendiri', satuan: 'ekor', gratis: 'Tanpa biaya pemotongan' },
  KAMBING: titipKambing
    ? { judul: 'Tipe C — Penitipan Kambing', keterangan: 'Titip kambing sendiri', satuan: 'ekor', gratis: 'Tanpa biaya' }
    : { judul: 'Kambing — Paket Masjid', keterangan: 'Kambing disediakan masjid', satuan: 'ekor', gratis: 'Tanpa biaya' },
})[jenis]

/** Rekening tujuan. Tidak tampil sama sekali bila masjid belum mengisinya. */
export function KartuRekening({ info }: { info: InfoDaftar }) {
  // Teks bebas lama hanya dipakai bila nomor rekening terstruktur belum diisi
  const rekening = isiNyata(info.no_rekening)
  const teks = rekening ? null : isiNyata(info.info_rekening)
  const nomor = rekening ? [rekening.replace(/\D/g, '')] : nomorRekening(teks)
  const atasNama = isiNyata(info.atas_nama_rekening)
  const kodeBank = isiNyata(info.kode_bank)
  if (!teks && !rekening) return null
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary-line bg-primary-soft px-3 py-2.5 text-left text-sm text-primary-text">
      <div className="min-w-0 flex-1 basis-36 break-words">
        {teks ? <p className="whitespace-pre-line font-semibold">{teks}</p> : <>
          <p className="text-xs font-semibold">{isiNyata(info.nama_bank) ?? 'Rekening'}{kodeBank && ` (kode ${kodeBank})`}</p>
          <p className="font-mono text-base font-bold">{rekening}</p>
          {atasNama && <p className="text-xs">a.n. {atasNama}</p>}
        </>}
      </div>
      {nomor.map((n) => (
        <button key={n} type="button" onClick={() => salinKe(n, 'Nomor rekening disalin')} className={`${TOMBOL.sekunder} px-2.5`}>
          Salin No. Rek{nomor.length > 1 && <span className="font-mono"> {n}</span>}
        </button>
      ))}
    </div>
  )
}

/** Permintaan satu orang sebagai tag kecil: bagian hewan dulu, lalu aktivitas dengan warnanya sendiri. Arti tag Antre dijelaskan sekali oleh KeteranganAntre. */
export function DaftarPengajuan({ nama, isi }: { nama: string; isi: Pengajuan[] }) {
  if (isi.length === 0) return null
  return (
    <ul aria-label={`Permintaan ${nama}`} className="mt-1 flex flex-wrap gap-1">
      {[...isi].sort((a, b) => Number(b.berkuota) - Number(a.berkuota)).map((p) => (
        <li key={p.kode} className={`inline-flex max-w-full items-center gap-1 break-words rounded-md border px-1.5 py-0.5 text-xs font-semibold ${p.tunggu ? 'border-(--proses-line) bg-(--proses-soft) text-(--proses)' : p.berkuota ? 'border-primary-line bg-primary-soft text-primary-text' : WARNA_AKTIVITAS}`}>
          {p.tunggu && <Hourglass size={12} aria-hidden className="flex-shrink-0" />}{p.label}{p.tunggu && ' (Antre)'}
        </li>
      ))}
    </ul>
  )
}

export function KeteranganAntre({ permintaan }: { permintaan: Pengajuan[][] }) {
  if (!permintaan.flat().some((p) => p.tunggu)) return null
  return (
    <p className="mt-2 text-sm text-body">Tanda <Hourglass size={14} aria-hidden className="inline align-[-2px] text-(--proses)" /> Antre berarti melebihi jatah 1 sapi — masuk Daftar Tunggu dan belum tentu dapat bila stok masjid habis.</p>
  )
}

export default function TandaTerima({ hasil, info, onLagi }: { hasil: HasilDaftar; info: InfoDaftar; onLagi: () => void }) {
  const judul = useRef<HTMLHeadingElement>(null)
  useEffect(() => { judul.current?.focus() }, [])
  const { kode_pendaftaran: kode, total_tagihan: total, daftar_pengqurban: nama } = hasil
  const paket = infoPaket(hasil.jenis_pilihan, info.kambing_is_penitipan).judul
  const jatah = jatahDaging(info, hasil.jenis_pilihan)
  const biaya = total === null ? 'Dikabari panitia' : total === 0 ? 'Tanpa biaya' : rupiah(total)
  const pesan = `Assalamu'alaikum, saya sudah mendaftar qurban di ${info.nama}.
Kode: ${kode}
Pendaftar: ${hasil.pendaftar}
Paket: ${paket}
Jumlah nama: ${hasil.jumlah_slot}
Total tagihan: ${biaya}`

  return (
    <section className={`${KARTU} mb-6 px-5 py-7 text-center`}>
      <CheckCircle2 size={44} aria-hidden className="mx-auto text-primary-text" />
      <h1 ref={judul} tabIndex={-1} className="mt-3 text-xl font-extrabold text-heading outline-none">Tanda Terima Pendaftaran</h1>
      <p className="mt-1 text-sm text-body">Pendaftaran Anda sudah diterima dan <strong>menunggu verifikasi panitia</strong>.</p>
      <div className="mt-5 rounded-xl border border-primary-line bg-primary-soft px-3 py-4">
        <p className="text-xs font-semibold text-primary-text">Kode Lacak & Pendaftaran</p>
        <p className="mt-1 font-mono text-2xl font-extrabold text-primary-text">{kode}</p>
        <button type="button" onClick={() => salinKe(kode, 'Kode lacak disalin')} className={`${TOMBOL.sekunder} mt-3`}><Copy size={16} aria-hidden /> Salin Kode</button>
        <p className="mt-3 text-sm text-primary-text">Simpan kode ini. Kode yang sama berlaku mulai sekarang sampai penyembelihan dan pengantaran selesai.</p>
      </div>
      <dl className="mt-4 space-y-1.5 text-left text-sm">
        {[['Masjid', info.nama], ['Pendaftar', hasil.pendaftar], ['Paket', paket], ...(jatah ? [['Jatah Daging', jatah]] : []), ['Total Tagihan', biaya]].map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 border-b border-line pb-1.5">
            <dt className="flex-shrink-0 text-muted">{k}</dt><dd className="min-w-0 break-words text-right font-semibold text-heading">{v}</dd>
          </div>
        ))}
        <div>
          <dt className="text-muted">Pengqurban ({nama.length} nama)</dt>
          <dd><ol className="mt-1 list-decimal space-y-1.5 pl-5 font-semibold text-heading">
            {nama.map((n, i) => (
              <li key={i} className="break-words">
                {n}
                <DaftarPengajuan nama={n} isi={hasil.permintaan[i] ?? []} />
              </li>
            ))}
          </ol></dd>
          <dd><KeteranganAntre permintaan={hasil.permintaan} /></dd>
          {hasil.permintaan.flat().some((p) => p.berkuota) && <dd className="mt-2 text-sm text-muted">Permintaan bagian adalah pengajuan, bukan jaminan pasti dapat. Pembagiannya mengikuti urutan persetujuan panitia.</dd>}
        </div>
      </dl>
      {!hasil.sudah_transfer && total !== 0 && <div className="mt-4"><KartuRekening info={info} /></div>}
      <div className="mt-5 flex flex-col gap-2.5">
        <Link href={`/tracking?kode=${kode}`} prefetch={false} className={TOMBOL.sekunder}><Search size={16} aria-hidden /> Lacak Status Pendaftaran Ini</Link>
        {info.cp_panitia.map((k) => (
          <a key={k.no_hp} href={tautanWa(k.no_hp, pesan)} target="_blank" rel="noopener noreferrer" className={`${TOMBOL.utama} py-2`}>
            <MessageCircle size={16} aria-hidden className="flex-shrink-0" />
            <span>Konfirmasi / Kirim Bukti via WA Panitia{info.cp_panitia.length > 1 && <span className="block text-xs font-normal">{k.nama}</span>}</span>
          </a>
        ))}
        <button type="button" onClick={onLagi} className={TOMBOL.sekunder}>Buat Pendaftaran Lain</button>
      </div>
    </section>
  )
}
