'use client'

import { useEffect, useRef } from 'react'
import { CheckCircle2, Copy, MessageCircle } from 'lucide-react'
import { toast } from 'sonner'
import { salin } from '@/components/ui/kontrol'
import { KARTU, TOMBOL } from '@/components/ui/gaya'
import { nomorRekening, rupiah } from '@/lib/pendaftaran'
import type { InfoDaftar, JenisPilihan } from '@/types'

/** Jawaban POST /api/daftar/[slug], ditambah nama pendaftar dari formulir. */
export interface HasilDaftar {
  kode_pendaftaran: string; total_tagihan: number | null; jumlah_slot: number; jenis_pilihan: JenisPilihan
  daftar_pengqurban: string[]; sudah_transfer: boolean; pendaftar: string
}

async function salinKe(teks: string, pesan: string) {
  if (await salin(teks)) toast.success(pesan)
}

export const tautanWa = (hp: string, pesan?: string) => `https://wa.me/${hp}${pesan ? `?text=${encodeURIComponent(pesan)}` : ''}`

export const infoPaket = (jenis: JenisPilihan, titipKambing: boolean) => ({
  SAPI_A: { judul: 'Sapi Tipe A', keterangan: 'Patungan sapi masjid · per 1/7 sapi (per orang)', satuan: 'orang', gratis: 'Tanpa biaya' },
  SAPI_B: { judul: 'Sapi Tipe B', keterangan: 'Penitipan 1 ekor sapi (bawa/beli sendiri)', satuan: 'ekor', gratis: 'Tanpa biaya pemotongan' },
  KAMBING: titipKambing
    ? { judul: 'Tipe C — Penitipan Kambing', keterangan: 'Kambing bawa/beli sendiri · per ekor', satuan: 'ekor', gratis: 'Tanpa biaya' }
    : { judul: 'Kambing — Paket Masjid', keterangan: 'Kambing disediakan masjid · per ekor', satuan: 'ekor', gratis: 'Tanpa biaya' },
})[jenis]

/** Rekening tujuan. Tidak tampil sama sekali bila masjid belum mengisinya. */
export function KartuRekening({ info }: { info: InfoDaftar }) {
  const baris = [['Bank', info.nama_bank], ['Kode Bank', info.kode_bank], ['No. Rekening', info.no_rekening], ['Atas Nama', info.atas_nama_rekening]].filter(([, v]) => v)
  // Teks bebas lama hanya dipakai bila nomor rekening terstruktur belum diisi
  const teks = info.no_rekening ? null : info.info_rekening
  const nomor = info.no_rekening ? [info.no_rekening.replace(/\D/g, '')] : nomorRekening(teks)
  if (!teks && baris.length === 0) return null
  return (
    <div className="rounded-xl border border-primary-line bg-primary-soft p-3.5 text-left text-sm text-primary-text">
      {teks ? <p className="whitespace-pre-line break-words font-semibold">{teks}</p> : (
        <dl className="space-y-1">
          {baris.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4"><dt>{k}</dt><dd className={`min-w-0 break-words text-right font-bold ${k === 'No. Rekening' ? 'font-mono text-base' : ''}`}>{v}</dd></div>
          ))}
        </dl>
      )}
      {nomor.map((n) => (
        <button key={n} type="button" onClick={() => salinKe(n, 'Nomor rekening disalin')} className={`${TOMBOL.sekunder} mt-2.5 w-full`}>
          <Copy size={16} aria-hidden /> Salin No. Rekening{nomor.length > 1 && <span className="font-mono"> {n}</span>}
        </button>
      ))}
    </div>
  )
}

export default function TandaTerima({ hasil, info, onLagi }: { hasil: HasilDaftar; info: InfoDaftar; onLagi: () => void }) {
  const judul = useRef<HTMLHeadingElement>(null)
  useEffect(() => { judul.current?.focus() }, [])
  const { kode_pendaftaran: kode, total_tagihan: total, daftar_pengqurban: nama } = hasil
  const paket = infoPaket(hasil.jenis_pilihan, info.kambing_is_penitipan).judul
  const biaya = total === null ? 'Dikabari panitia' : total === 0 ? 'Tanpa biaya' : rupiah(total)
  const pesan = `Assalamu'alaikum, saya sudah mendaftar qurban di ${info.nama}.
Kode: ${kode}
Pendaftar: ${hasil.pendaftar}
Paket: ${paket}
Jumlah nama: ${hasil.jumlah_slot}
Total tagihan: ${biaya}`

  return (
    <section className={`${KARTU} px-5 py-7 text-center`}>
      <CheckCircle2 size={44} aria-hidden className="mx-auto text-primary-text" />
      <h1 ref={judul} tabIndex={-1} className="mt-3 text-xl font-extrabold text-heading outline-none">Tanda Terima Pendaftaran</h1>
      <p className="mt-1 text-sm text-body">Pendaftaran Anda sudah diterima dan <strong>menunggu verifikasi panitia</strong>.</p>
      <div className="mt-5 rounded-xl border border-primary-line bg-primary-soft px-3 py-4">
        <p className="text-xs font-semibold text-primary-text">Kode Pendaftaran</p>
        <p className="mt-1 font-mono text-2xl font-extrabold text-primary-text">{kode}</p>
        <button type="button" onClick={() => salinKe(kode, 'Kode pendaftaran disalin')} className={`${TOMBOL.sekunder} mt-3`}><Copy size={16} aria-hidden /> Salin Kode</button>
      </div>
      <dl className="mt-4 space-y-1.5 text-left text-sm">
        {[['Masjid', info.nama], ['Pendaftar', hasil.pendaftar], ['Paket', paket], ['Total Tagihan', biaya]].map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 border-b border-line pb-1.5">
            <dt className="flex-shrink-0 text-muted">{k}</dt><dd className="min-w-0 break-words text-right font-semibold text-heading">{v}</dd>
          </div>
        ))}
        <div>
          <dt className="text-muted">Pengqurban ({nama.length} nama)</dt>
          <dd><ol className="mt-1 list-decimal space-y-0.5 pl-5 font-semibold text-heading">{nama.map((n, i) => <li key={i} className="break-words">{n}</li>)}</ol></dd>
        </div>
      </dl>
      {!hasil.sudah_transfer && total !== 0 && <div className="mt-4"><KartuRekening info={info} /></div>}
      <p className="mt-4 text-sm text-body">Simpan kode ini atau ambil tangkapan layar. Kode ini untuk bertanya ke panitia, bukan kode tracking hewan.</p>
      <div className="mt-5 flex flex-col gap-2.5">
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
