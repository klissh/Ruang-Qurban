'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { CheckCircle2, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { AreaTeks, Isian, IsianRupiah, salin } from '@/components/ui/kontrol'
import { INPUT, KARTU, LABEL, TOMBOL } from '@/components/ui/gaya'
import { pesanError } from '@/lib/errors'
import { kompresGambar } from '@/lib/kompresGambar'
import { hargaPilihan, nomorRekening, rupiah } from '@/lib/pendaftaran'
import { METODE_AMBIL, PILIHAN_LABEL } from '@/lib/statusLabels'
import { JENIS_PILIHAN, type InfoDaftar, type JenisPilihan, type MetodeAmbil } from '@/types'

async function salinKe(teks: string, pesan: string) {
  if (await salin(teks)) toast.success(pesan)
}

const kartuPilihan = 'flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-line-strong bg-surface px-3.5 py-2 text-sm text-body has-checked:border-primary-line has-checked:bg-primary-soft has-checked:text-primary-text has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary'

interface Bukti { berkas: Blob; pratinjau: string }

export default function FormDaftar({ info }: { info: InfoDaftar }) {
  const [jenis, setJenis] = useState<JenisPilihan | null>(null)
  const [metode, setMetode] = useState<MetodeAmbil>('DIANTAR')
  const [nominal, setNominal] = useState<number | null>(null)
  const [bukti, setBukti] = useState<Bukti | null>(null)
  const [memproses, setMemproses] = useState(false)
  const [mengirim, setMengirim] = useState(false)
  const [galat, setGalat] = useState('')
  const [selesai, setSelesai] = useState<{ kode: string; nama: string; jenis: JenisPilihan } | null>(null)
  const idBukti = useId()
  const inputBukti = useRef<HTMLInputElement>(null)
  const rekening = nomorRekening(info.info_rekening)
  const harga = jenis && hargaPilihan(info, jenis)

  // Pratinjau memegang salinan foto di memori sampai dilepas
  useEffect(() => () => { if (bukti) URL.revokeObjectURL(bukti.pratinjau) }, [bukti])

  async function pilihBukti(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget
    const berkas = input.files?.[0]
    if (!berkas) return
    setMemproses(true)
    setGalat('')
    try {
      const hasil = await kompresGambar(berkas)
      setBukti({ berkas: hasil, pratinjau: URL.createObjectURL(hasil) })
    } catch (err) {
      setBukti(null)
      input.value = '' // foto yang sama bisa dipilih lagi
      setGalat(pesanError(err, 'Foto tidak bisa dibuka'))
    } finally {
      setMemproses(false)
    }
  }

  async function kirim(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (mengirim || memproses || !jenis) return
    if (nominal && !bukti) { setGalat('Sertakan foto bukti transfer, atau kosongkan nominal bila belum membayar.'); return }
    const isi = new FormData(e.currentTarget)
    if (bukti) isi.set('bukti', bukti.berkas, 'bukti')
    setMengirim(true)
    setGalat('')
    try {
      const res = await fetch(`/api/daftar/${encodeURIComponent(info.slug)}`, { method: 'POST', body: isi })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setSelesai({ kode: data.kode_pendaftaran, nama: String(isi.get('nama_lengkap')), jenis })
      window.scrollTo({ top: 0 })
    } catch (err) {
      setGalat(err instanceof TypeError || err instanceof SyntaxError ? 'Koneksi gagal. Isian Anda masih ada, silakan coba kirim lagi.' : pesanError(err, 'Pendaftaran gagal dikirim'))
    } finally {
      setMengirim(false)
    }
  }

  if (selesai) return (
    <TandaTerima {...selesai} masjid={info.nama} onLagi={() => {
      setSelesai(null); setJenis(null); setMetode('DIANTAR'); setNominal(null); setBukti(null)
    }} />
  )

  return (
    <form onSubmit={kirim} className="space-y-4 [&_input]:text-base [&_textarea]:text-base">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-heading">Daftar Qurban</h1>
        <p className="mt-1 text-sm text-body">Satu formulir untuk satu nama. Panitia memeriksa pembayaran sebelum pendaftaran disahkan.</p>
      </div>
      {info.catatan_pendaftaran && (
        <p className={`${KARTU} whitespace-pre-line break-words px-4 py-3 text-sm text-body`}>{info.catatan_pendaftaran}</p>
      )}

      <fieldset className={`${KARTU} px-4 pb-4 pt-1`}>
        <legend className="float-left mb-2 w-full pt-2 text-base font-bold text-heading">1. Pilih hewan</legend>
        <div className="clear-both space-y-2">
          {JENIS_PILIHAN.map((j) => {
            const h = hargaPilihan(info, j)
            return (
              <label key={j} htmlFor={`jenis-${j}`} className={kartuPilihan}>
                <input id={`jenis-${j}`} type="radio" name="jenis_pilihan" value={j} required checked={jenis === j} onChange={() => setJenis(j)}
                  className="h-5 w-5 flex-shrink-0 accent-(--primary-solid)" />
                <span className="flex-1 font-semibold">{PILIHAN_LABEL[j]}<span className="block text-xs font-normal">{j === 'KAMBING' ? '1 ekor untuk 1 orang' : '1/7 sapi untuk 1 orang'}</span></span>
                <span className="text-right font-bold">{h === null ? <span className="text-xs font-semibold">Tanya panitia</span> : rupiah(h)}</span>
              </label>
            )
          })}
        </div>
      </fieldset>

      <section aria-labelledby="judul-data" className={`${KARTU} space-y-3 p-4`}>
        <h2 id="judul-data" className="text-base font-bold text-heading">2. Data diri</h2>
        <Isian label="Nama Lengkap *" name="nama_lengkap" autoComplete="name" required minLength={3} maxLength={255} />
        <Isian label="Qurban Atas Nama (opsional)" name="atas_nama" maxLength={255} placeholder="Nama keluarga bila mewakili" />
        <Isian label="No. WhatsApp *" name="no_hp" type="tel" autoComplete="tel" required maxLength={20} placeholder="08xxxxxxxxxx" />
        <div role="group" aria-label="Pengambilan daging">
          <p className={LABEL}>Pengambilan Daging</p>
          <div className="space-y-2">
            {(Object.keys(METODE_AMBIL) as MetodeAmbil[]).map((m) => (
              <label key={m} htmlFor={`metode-${m}`} className={`${kartuPilihan} min-h-11 font-semibold`}>
                <input id={`metode-${m}`} type="radio" name="metode_ambil" value={m} checked={metode === m} onChange={() => setMetode(m)}
                  className="h-5 w-5 flex-shrink-0 accent-(--primary-solid)" />
                {METODE_AMBIL[m].label}
              </label>
            ))}
          </div>
        </div>
        <AreaTeks label={metode === 'DIANTAR' ? 'Alamat Lengkap *' : 'Alamat Lengkap (opsional)'} name="alamat_lengkap" autoComplete="street-address"
          required={metode === 'DIANTAR'} maxLength={1000} />
        <Isian label="Permintaan Khusus (opsional)" name="catatan_khusus" maxLength={500} placeholder="Minta 1 kaki & buntut" />
      </section>

      <section aria-labelledby="judul-bayar" className={`${KARTU} space-y-3 p-4`}>
        <h2 id="judul-bayar" className="text-base font-bold text-heading">3. Pembayaran</h2>
        {info.info_rekening && (
          <div className="rounded-xl border border-primary-line bg-primary-soft p-3.5">
            <p className="whitespace-pre-line break-words text-sm font-semibold text-primary-text">{info.info_rekening}</p>
            {rekening.map((n) => (
              <button key={n} type="button" onClick={() => salinKe(n, 'Nomor rekening disalin')} className={`${TOMBOL.sekunder} mt-2.5 w-full`}>
                <Copy size={16} aria-hidden /> Salin No. Rekening{rekening.length > 1 && <span className="font-mono"> {n}</span>}
              </button>
            ))}
          </div>
        )}
        {harga !== null && <p className="text-sm text-body">Yang perlu dibayar: <strong className="text-heading">{rupiah(harga)}</strong></p>}
        <IsianRupiah label="Nominal yang Ditransfer (Rp)" name="nominal_transfer" nilai={nominal} onUbah={setNominal} placeholder="0"
          petunjuk="Boleh DP dulu. Kosongkan bila belum membayar." />
        <div>
          <label htmlFor={idBukti} className={LABEL}>Foto Bukti Transfer</label>
          <input id={idBukti} ref={inputBukti} type="file" accept="image/jpeg,image/png,image/webp" onChange={pilihBukti} disabled={memproses || mengirim} aria-describedby={`${idBukti}-p`}
            className={`${INPUT} cursor-pointer file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-primary-soft file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-primary-text`} />
          <p id={`${idBukti}-p`} aria-live="polite" className="mt-1 text-xs text-muted">
            {memproses ? 'Mengecilkan foto...' : bukti ? `Foto siap dikirim (${Math.ceil(bukti.berkas.size / 1024)} KB)` : 'JPG, PNG, atau WebP. Foto dikecilkan otomatis dan hanya bisa dilihat panitia.'}
          </p>
          {bukti && (
            <div className="mt-2 flex items-start gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- foto lokal, belum ada di server */}
              <img src={bukti.pratinjau} alt="Pratinjau bukti transfer" className="max-h-56 max-w-[60%] rounded-xl border border-line" />
              <button type="button" onClick={() => { setBukti(null); if (inputBukti.current) inputBukti.current.value = '' }} className={`${TOMBOL.sekunder} px-3`}>Hapus Foto</button>
            </div>
          )}
        </div>
      </section>

      {/* Jebakan bot: tidak terlihat, tidak terjangkau Tab, dan dilewati pembaca layar */}
      <div aria-hidden className="absolute left-[-9999px] h-px w-px overflow-hidden">
        <label htmlFor="situs_web">Situs web</label>
        <input id="situs_web" name="situs_web" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      {galat && <p role="alert" className="rounded-xl border border-(--gagal-line) bg-gagal-soft px-3.5 py-3 text-sm font-semibold text-gagal">{galat}</p>}
      <button type="submit" disabled={mengirim || memproses} className={`${TOMBOL.utama} min-h-12 w-full text-base`}>
        {mengirim ? 'Mengirim...' : 'Kirim Pendaftaran'}
      </button>
    </form>
  )
}

function TandaTerima({ kode, nama, jenis, masjid, onLagi }: { kode: string; nama: string; jenis: JenisPilihan; masjid: string; onLagi: () => void }) {
  const judul = useRef<HTMLHeadingElement>(null)
  useEffect(() => { judul.current?.focus() }, [])
  return (
    <section className={`${KARTU} px-5 py-7 text-center`}>
      <CheckCircle2 size={44} aria-hidden className="mx-auto text-primary-text" />
      <h1 ref={judul} tabIndex={-1} className="mt-3 text-xl font-extrabold text-heading outline-none">Tanda Terima Pendaftaran</h1>
      <p className="mt-1 text-sm text-body">Pendaftaran Anda sudah diterima dan <strong>menunggu verifikasi panitia</strong>.</p>
      <div className="mt-5 rounded-xl border border-primary-line bg-primary-soft px-3 py-4">
        <p className="text-xs font-semibold text-primary-text">Kode Pendaftaran</p>
        <p className="mt-1 font-mono text-2xl font-extrabold text-primary-text">{kode}</p>
      </div>
      <dl className="mt-4 space-y-1.5 text-left text-sm">
        {[['Nama', nama], ['Pilihan', PILIHAN_LABEL[jenis]], ['Masjid', masjid]].map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 border-b border-line pb-1.5">
            <dt className="text-muted">{k}</dt><dd className="min-w-0 break-words text-right font-semibold text-heading">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-sm text-body">Simpan kode ini atau ambil tangkapan layar. Kode ini untuk bertanya ke panitia, bukan kode tracking hewan.</p>
      <div className="mt-5 flex flex-col gap-2.5 sm:flex-row *:flex-1">
        <button type="button" onClick={() => salinKe(kode, 'Kode pendaftaran disalin')} className={TOMBOL.utama}><Copy size={16} aria-hidden /> Salin Kode</button>
        <button type="button" onClick={onLagi} className={TOMBOL.sekunder}>Daftarkan Orang Lain</button>
      </div>
    </section>
  )
}
