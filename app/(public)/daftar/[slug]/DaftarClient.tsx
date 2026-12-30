'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, MessageCircle, Plus, Trash2, Users } from 'lucide-react'
import { AreaTeks, Isian, IsianRupiah, PilihSatu } from '@/components/ui/kontrol'
import { INPUT, KARTU, LABEL, TOMBOL, TOMBOL_IKON } from '@/components/ui/gaya'
import { pesanError } from '@/lib/errors'
import { kompresGambar } from '@/lib/kompresGambar'
import { hargaPilihan, MAKS_NAMA, rincianTagihan, rupiah, totalTagihan } from '@/lib/pendaftaran'
import { METODE_AMBIL } from '@/lib/statusLabels'
import type { InfoDaftar, JenisPilihan, MetodeAmbil, SumberHewan } from '@/types'
import TandaTerima, { infoPaket, KartuRekening, tautanWa, type HasilDaftar } from './TandaTerima'

const kartuPilihan = 'flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-line-strong bg-surface px-3.5 py-2 text-sm text-body has-checked:border-primary-line has-checked:bg-primary-soft has-checked:text-primary-text has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary'
const RADIO = 'h-5 w-5 flex-shrink-0 accent-(--primary-solid)'
const PERMINTAAN = ['Kaki', 'Kepala', 'Buntut', 'Iga', 'Tanpa Tulang', 'Sembelih Sendiri']

interface Bukti { berkas: Blob; pratinjau: string }

export default function DaftarClient({ info, paket }: { info: InfoDaftar; paket: JenisPilihan[] }) {
  const [jenis, setJenis] = useState<JenisPilihan | null>(paket.length === 1 ? paket[0] : null)
  const [nama, setNama] = useState([''])
  const [barisBaru, setBarisBaru] = useState(-1)
  const [pendaftar, setPendaftar] = useState('')
  const [ikutPendaftar, setIkutPendaftar] = useState(false)
  const [sumber, setSumber] = useState<SumberHewan | null>(null)
  const [metode, setMetode] = useState<MetodeAmbil>('DIANTAR')
  const [permintaan, setPermintaan] = useState('')
  const [transfer, setTransfer] = useState<'sudah' | 'nanti' | null>(null)
  const [nominalDiubah, setNominalDiubah] = useState<number | null>()
  const [bukti, setBukti] = useState<Bukti | null>(null)
  const [memproses, setMemproses] = useState(false)
  const [mengirim, setMengirim] = useState(false)
  const [galat, setGalat] = useState('')
  const [selesai, setSelesai] = useState<HasilDaftar | null>(null)
  const idBukti = useId()
  const inputBukti = useRef<HTMLInputElement>(null)

  const maks = jenis ? MAKS_NAMA[jenis] : 7
  const total = jenis && totalTagihan(info, jenis, nama.length)
  const gratis = jenis !== null && total === 0
  const nominal = nominalDiubah === undefined ? total : nominalDiubah // terisi total tagihan sampai pendaftar mengubahnya
  const titipan = jenis === 'SAPI_B' || (jenis === 'KAMBING' && info.kambing_is_penitipan)

  // Pratinjau memegang salinan foto di memori sampai dilepas
  useEffect(() => () => { if (bukti) URL.revokeObjectURL(bukti.pratinjau) }, [bukti])

  function pilihJenis(j: JenisPilihan) {
    setJenis(j)
    // Baris kosong yang kelebihan dibuang; nama yang sudah diketik tidak pernah dihapus diam-diam
    setNama((p) => p.length > MAKS_NAMA[j] ? p.filter((n, i) => i === 0 || n.trim()) : p)
  }

  function hapusNama(i: number) {
    if (i === 0) setIkutPendaftar(false)
    setBarisBaru(-1)
    setNama((p) => p.filter((_, k) => k !== i))
  }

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
    if (nama.length > maks) { setGalat(`Pilihan ini maksimal ${maks} nama. Hapus ${nama.length - maks} nama, atau daftarkan sisanya di formulir terpisah.`); return }
    const sudah = !gratis && transfer === 'sudah'
    if (sudah && (!bukti || !nominal)) { setGalat('Isi nominal dan sertakan foto bukti transfer, atau pilih "Daftar Dulu, Transfer Nanti".'); return }
    const isi = new FormData(e.currentTarget)
    isi.set('daftar_pengqurban', JSON.stringify(nama.map((n, i) => i === 0 && ikutPendaftar ? pendaftar : n)))
    isi.set('sudah_transfer', String(sudah))
    if (sudah && bukti) isi.set('bukti', bukti.berkas, 'bukti')
    setMengirim(true)
    setGalat('')
    try {
      const res = await fetch(`/api/daftar/${encodeURIComponent(info.slug)}`, { method: 'POST', body: isi })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setSelesai({ ...data, pendaftar: pendaftar.trim() })
      window.scrollTo({ top: 0 })
    } catch (err) {
      setGalat(err instanceof TypeError || err instanceof SyntaxError ? 'Koneksi gagal. Isian Anda masih ada, silakan coba kirim lagi.' : pesanError(err, 'Pendaftaran gagal dikirim'))
    } finally {
      setMengirim(false)
    }
  }

  if (selesai) return (
    <TandaTerima hasil={selesai} info={info} onLagi={() => {
      setSelesai(null); setNama(['']); setPendaftar(''); setIkutPendaftar(false); setSumber(null); setMetode('DIANTAR')
      setPermintaan(''); setTransfer(null); setNominalDiubah(undefined); setBukti(null); setJenis(paket.length === 1 ? paket[0] : null)
    }} />
  )

  return (
    <form onSubmit={kirim} className="space-y-4 [&_input]:text-base [&_textarea]:text-base">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-heading">Daftar Qurban</h1>
        <p className="mt-1 text-sm text-body">Satu formulir bisa untuk satu keluarga atau rombongan. Panitia memeriksa setiap pendaftaran sebelum disahkan.</p>
      </div>
      <Ketentuan info={info} />

      <fieldset className={`${KARTU} px-4 pb-4 pt-1`}>
        <legend className="float-left mb-2 w-full pt-2 text-base font-bold text-heading">1. Pilih paket dan nama</legend>
        <div className="clear-both space-y-2">
          {paket.map((j) => {
            const { judul, keterangan, satuan, gratis } = infoPaket(j, info.kambing_is_penitipan)
            const harga = hargaPilihan(info, j)
            return (
              <label key={j} htmlFor={`jenis-${j}`} className={kartuPilihan}>
                <input id={`jenis-${j}`} type="radio" name="jenis_pilihan" value={j} required checked={jenis === j} onChange={() => pilihJenis(j)} className={RADIO} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{judul}</span>
                  <span className="block text-xs">{keterangan}</span>
                  <span className="mt-0.5 block font-bold">{harga === null ? 'Biaya: tanya panitia' : harga === 0 ? gratis : `${rupiah(harga)} / ${satuan}`}</span>
                </span>
              </label>
            )
          })}
        </div>

        <div role="group" aria-labelledby="judul-nama" className="mt-5 space-y-3">
          <div>
            <h2 id="judul-nama" className="text-sm font-bold text-heading">Daftar Nama Pengqurban</h2>
            <p className="text-xs text-muted">{jenis === 'KAMBING' ? 'Satu nama untuk satu ekor kambing, maksimal 5.' : 'Nama yang dibacakan saat penyembelihan, maksimal 7 untuk satu sapi.'}</p>
          </div>
          {nama.map((n, i) => {
            const ikut = i === 0 && ikutPendaftar
            return (
              <div key={i}>
                <div className="flex items-end gap-1">
                  <div className="min-w-0 flex-1">
                    <Isian label={`Pengqurban #${i + 1}`} placeholder={ikut ? 'Mengikuti Nama Pendaftar di bawah' : 'Fulan bin Fulan'} required maxLength={150} autoComplete="off"
                      autoFocus={i === barisBaru} readOnly={ikut} value={ikut ? pendaftar : n}
                      onChange={(e) => setNama((p) => p.map((v, k) => k === i ? e.target.value : v))} />
                  </div>
                  {nama.length > 1 && (
                    <button type="button" aria-label={`Hapus pengqurban #${i + 1}`} onClick={() => hapusNama(i)} className={TOMBOL_IKON}><Trash2 size={18} aria-hidden /></button>
                  )}
                </div>
                {i === 0 && (
                  <button type="button" aria-pressed={ikutPendaftar} onClick={() => setIkutPendaftar(!ikutPendaftar)}
                    className={`mt-1.5 min-h-11 cursor-pointer rounded-xl border px-3 text-sm font-semibold ${ikutPendaftar ? 'border-primary-line bg-primary-soft text-primary-text' : 'border-line-strong bg-surface text-body hover:bg-surface-2'}`}>
                    Sama dengan Nama Pendaftar
                  </button>
                )}
              </div>
            )
          })}
          <div className="flex flex-wrap gap-2">
            {nama.length < maks && (
              <button type="button" onClick={() => { setBarisBaru(nama.length); setNama([...nama, '']) }} className={`${TOMBOL.sekunder} flex-auto px-3`}><Plus size={16} aria-hidden /> Tambah Nama</button>
            )}
            {(jenis === 'SAPI_A' || jenis === 'SAPI_B') && nama.length < 7 && (
              <button type="button" onClick={() => { setBarisBaru(-1); setNama([...nama, ...Array<string>(7 - nama.length).fill('')]) }} className={`${TOMBOL.sekunder} flex-auto px-3`}><Users size={16} aria-hidden /> Isi 7 Orang (1 Sapi Penuh)</button>
            )}
          </div>
          {nama.length > maks && <p role="alert" className="text-sm font-semibold text-gagal">Pilihan ini maksimal {maks} nama. Hapus {nama.length - maks} nama.</p>}
        </div>

        {titipan && (
          <div role="group" aria-labelledby="judul-datang" className="mt-5 space-y-3 border-t border-line pt-4">
            <h2 id="judul-datang" className="text-sm font-bold text-heading">Info Kedatangan Hewan (opsional)</h2>
            <PilihSatu label="Hewan datang dengan cara" nilai={sumber} onPilih={(s) => setSumber(s === sumber ? null : s)}
              pilihan={[{ key: 'BAWA_SENDIRI', label: 'Bawa Sendiri' }, { key: 'PEDAGANG', label: 'Dikirim Pedagang' }]} />
            <input type="hidden" name="sumber_hewan" value={sumber ?? ''} />
            {sumber === 'PEDAGANG' && <>
              <Isian label="Nama Pedagang/Pengirim" name="nama_pengirim" maxLength={255} autoComplete="off" />
              <Isian label="No. HP Pengirim" name="no_hp_pengirim" type="tel" maxLength={20} autoComplete="off" placeholder="08xxxxxxxxxx" />
            </>}
          </div>
        )}
      </fieldset>

      <section aria-labelledby="judul-data" className={`${KARTU} space-y-3 p-4`}>
        <div>
          <h2 id="judul-data" className="text-base font-bold text-heading">2. Data pendaftar</h2>
          <p className="text-xs text-muted">Cukup diisi sekali untuk seluruh nama di atas.</p>
        </div>
        <Isian label="Nama Pendaftar *" name="nama_lengkap" autoComplete="name" required minLength={3} maxLength={150} value={pendaftar} onChange={(e) => setPendaftar(e.target.value)} />
        <Isian label="No. WhatsApp *" name="no_hp" type="tel" autoComplete="tel" required maxLength={20} placeholder="08xxxxxxxxxx" />
        <div role="group" aria-label="Pengambilan daging">
          <p className={LABEL}>Pengambilan Daging</p>
          <div className="space-y-2">
            {(Object.keys(METODE_AMBIL) as MetodeAmbil[]).map((m) => (
              <label key={m} htmlFor={`metode-${m}`} className={`${kartuPilihan} min-h-11 font-semibold`}>
                <input id={`metode-${m}`} type="radio" name="metode_ambil" value={m} checked={metode === m} onChange={() => setMetode(m)} className={RADIO} />
                {METODE_AMBIL[m].label}
              </label>
            ))}
          </div>
        </div>
        <AreaTeks label={metode === 'DIANTAR' ? 'Alamat Lengkap *' : 'Alamat Lengkap (opsional)'} name="alamat_lengkap" autoComplete="street-address"
          petunjuk="Tulis cluster atau nama jalan, nomor rumah, dan RT/RW." required={metode === 'DIANTAR'} minLength={metode === 'DIANTAR' ? 5 : undefined} maxLength={1000} />
        <Isian label="Permintaan Khusus (opsional)" name="catatan_khusus" maxLength={500} placeholder="Minta 1 kaki & buntut" value={permintaan} onChange={(e) => setPermintaan(e.target.value)} />
        <div role="group" aria-label="Tambah permintaan cepat" className="flex flex-wrap gap-2">
          {PERMINTAAN.map((p) => (
            <button key={p} type="button" className={`${TOMBOL.sekunder} rounded-full px-3.5`}
              onClick={() => setPermintaan((t) => t.toLowerCase().includes(p.toLowerCase()) ? t : [t.trim(), p].filter(Boolean).join(', '))}>
              <Plus size={14} aria-hidden /> {p}
            </button>
          ))}
        </div>
      </section>

      <section aria-labelledby="judul-bayar" className={`${KARTU} space-y-3 p-4`}>
        <h2 id="judul-bayar" className="text-base font-bold text-heading">3. Biaya dan akad</h2>
        <div role="status" className="rounded-xl bg-surface-2 px-3.5 py-3 text-sm text-body">
          <p className="text-xs text-muted">Ringkasan Tagihan</p>
          <p className="mt-0.5 font-bold text-heading">{jenis ? rincianTagihan(info, jenis, nama.length) : 'Pilih paket lebih dulu'}</p>
        </div>
        {gratis && <p className="text-sm text-body">Pendaftaran ini tidak memerlukan pembayaran transfer. Langsung kirim setelah menyetujui akad.</p>}
        {jenis && !gratis && <>
          <KartuRekening info={info} />
          <fieldset>
            <legend className={LABEL}>Pembayaran *</legend>
            <div className="space-y-2">
              {([['sudah', 'Sudah Transfer (Upload Bukti)'], ['nanti', 'Daftar Dulu, Transfer Nanti']] as const).map(([key, label]) => (
                <label key={key} htmlFor={`transfer-${key}`} className={`${kartuPilihan} min-h-12 font-semibold`}>
                  <input id={`transfer-${key}`} type="radio" name="opsi_transfer" required checked={transfer === key} onChange={() => { setTransfer(key); setGalat('') }} className={RADIO} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          {transfer === 'sudah' && <>
            <IsianRupiah label="Nominal yang Ditransfer (Rp)" name="nominal_transfer" nilai={nominal} onUbah={setNominalDiubah} placeholder="0"
              petunjuk="Ubah bila baru membayar DP." />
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
          </>}
        </>}
        <label htmlFor="akad" className="flex cursor-pointer items-start gap-3 rounded-xl border border-line-strong p-3.5 text-sm text-body has-checked:border-primary-line has-checked:bg-primary-soft has-checked:text-primary-text">
          <input id="akad" type="checkbox" name="akad_disetujui" value="true" required className={`${RADIO} mt-0.5`} />
          <span>Bismillaahirrahmaanirrahiim. Dengan mengharap ridha Allah dan pahala beribadah Qurban, saya mendaftar sebagai peng-Qurban {info.nama} dan menyatakan data yang saya tuliskan adalah benar adanya.</span>
        </label>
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

function Ketentuan({ info }: { info: InfoDaftar }) {
  const isi = [['Pelaksanaan', info.info_pelaksanaan], ['Porsi Daging', info.info_porsi], ['Catatan Panitia', info.catatan_pendaftaran]].filter(([, teks]) => teks)
  if (isi.length + info.cp_panitia.length === 0) return null
  return (
    <details className={`${KARTU} group text-sm`}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-primary-text">Lihat Ketentuan, Porsi Daging &amp; Kontak Panitia</span>
          {isi[0] && <span className="mt-0.5 line-clamp-2 text-xs text-body group-open:hidden">{isi[0][1]}</span>}
        </span>
        <ChevronDown size={18} aria-hidden className="flex-shrink-0 text-muted group-open:rotate-180" />
      </summary>
      <div className="space-y-3 border-t border-line px-4 pb-4 pt-3">
        {isi.map(([judul, teks]) => (
          <div key={judul}>
            <h2 className="font-bold text-heading">{judul}</h2>
            <p className="whitespace-pre-line break-words text-body">{teks}</p>
          </div>
        ))}
        {info.cp_panitia.map((k) => (
          <div key={k.no_hp} className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 break-words font-semibold text-heading">{k.nama}{k.peran && <span className="block text-xs font-normal text-muted">{k.peran}</span>}</p>
            <a href={tautanWa(k.no_hp)} target="_blank" rel="noopener noreferrer" className={`${TOMBOL.sekunder} px-3`}>
              <MessageCircle size={16} aria-hidden /> Chat Panitia via WA<span className="sr-only"> ({k.nama})</span>
            </a>
          </div>
        ))}
      </div>
    </details>
  )
}
