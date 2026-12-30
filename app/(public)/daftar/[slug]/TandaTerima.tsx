'use client'

import { useEffect, useRef } from 'react'
import { CheckCircle2, Copy, MessageCircle } from 'lucide-react'
import { toast } from 'sonner'
import { salin } from '@/components/ui/kontrol'
import { KARTU, LENCANA, TOMBOL } from '@/components/ui/gaya'
import { nomorRekening, rupiah } from '@/lib/pendaftaran'
import type { InfoDaftar, JenisPilihan } from '@/types'

/** Jawaban POST /api/daftar/[slug], ditambah nama pendaftar dan label permintaan tiap nama dari formulir. */
export interface HasilDaftar {
  kode_pendaftaran: string; total_tagihan: number | null; jumlah_slot: number; jenis_pilihan: JenisPilihan
  daftar_pengqurban: string[]; sudah_transfer: boolean; pendaftar: string; permintaan: string[][]
}

async function salinKe(teks: string, pesan: string) {
  if (await salin(teks)) toast.success(pesan)
}

export const tautanWa = (hp: string, pesan?: string) => `https://wa.me/${hp}${pesan ? `?text=${encodeURIComponent(pesan)}` : ''}`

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
  const teks = info.no_rekening ? null : info.info_rekening
  const nomor = info.no_rekening ? [info.no_rekening.replace(/\D/g, '')] : nomorRekening(teks)
  if (!teks && !info.no_rekening) return null
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary-line bg-primary-soft px-3 py-2.5 text-left text-sm text-primary-text">
      <div className="min-w-0 flex-1 basis-36 break-words">
        {teks ? <p className="whitespace-pre-line font-semibold">{teks}</p> : <>
          <p className="text-xs font-semibold">{info.nama_bank ?? 'Rekening'}{info.kode_bank && ` (kode ${info.kode_bank})`}</p>
          <p className="font-mono text-base font-bold">{info.no_rekening}</p>
          {info.atas_nama_rekening && <p className="text-xs">a.n. {info.atas_nama_rekening}</p>}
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
    <section className={`${KARTU} mb-6 px-5 py-7 text-center`}>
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
          <dd><ol className="mt-1 list-decimal space-y-1.5 pl-5 font-semibold text-heading">
            {nama.map((n, i) => (
              <li key={i} className="break-words">
                {n}
                {hasil.permintaan[i]?.length > 0 && (
                  <ul aria-label={`Permintaan ${n}`} className="mt-1 flex flex-wrap gap-1.5">
                    {hasil.permintaan[i].map((p) => <li key={p} className={`${LENCANA} max-w-full whitespace-normal! border-primary-line bg-primary-soft text-primary-text`}>{p}</li>)}
                  </ul>
                )}
              </li>
            ))}
          </ol></dd>
          {hasil.permintaan.some((p) => p.length) && <dd className="mt-2 text-xs text-muted">Bagian yang kuotanya terbatas mengikuti urutan persetujuan panitia.</dd>}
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
