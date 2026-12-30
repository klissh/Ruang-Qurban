'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Check, Pencil, Plus, Trash2, Users } from 'lucide-react'
import { AreaTeks, Isian, IsianRupiah, PilihSatu } from '@/components/ui/kontrol'
import { INPUT, KARTU, LABEL, TOMBOL, TOMBOL_IKON } from '@/components/ui/gaya'
import PilihPermintaan from '@/components/permintaan/PilihPermintaan'
import { pesanError } from '@/lib/errors'
import { rapikanHp } from '@/lib/importParser'
import { kompresGambar } from '@/lib/kompresGambar'
import { galatTransfer, hargaPilihan, MAKS_NAMA, rincianTagihan, rupiah, totalTagihan } from '@/lib/pendaftaran'
import { chipPublik, jenisHewan, maksPermintaan, rekapKuota } from '@/lib/permintaan'
import type { InfoDaftar, JenisPilihan, MetodeAmbil, SumberHewan } from '@/types'
import TandaTerima, { infoPaket, KartuRekening, type HasilDaftar } from './TandaTerima'

const RADIO = 'h-5 w-5 flex-shrink-0 accent-(--primary-solid)'
const LANGKAH = ['Paket & Kontak', 'Nama Qurban', 'Bayar & Kirim']
const CARA_AMBIL: { key: MetodeAmbil; label: string }[] = [{ key: 'DIANTAR', label: 'Diantar' }, { key: 'AMBIL_SENDIRI', label: 'Ambil Sendiri' }, { key: 'DISEDEKAHKAN', label: 'Sedekah' }]

/** `di` = penanda data-isian yang perlu diperbaiki, supaya fokus langsung ke sana. */
interface Galat { pesan: string; di?: string }
interface Bukti { berkas: Blob; pratinjau: string }
interface Orang { nama: string; kode: string[] }
const KOSONG: Orang = { nama: '', kode: [] }

export default function DaftarClient({ info, paket }: { info: InfoDaftar; paket: JenisPilihan[] }) {
  const [langkah, setLangkah] = useState(1)
  const [jenis, setJenis] = useState<JenisPilihan | null>(paket.length === 1 ? paket[0] : null)
  const [orang, setOrang] = useState([KOSONG])
  const [terbuka, setTerbuka] = useState(-1) // baris yang chip permintaannya sedang dibuka
  const [barisBaru, setBarisBaru] = useState(-1)
  const [pendaftar, setPendaftar] = useState('')
  const [sumber, setSumber] = useState<SumberHewan | null>(null)
  const [metode, setMetode] = useState<MetodeAmbil>('DIANTAR')
  const [transfer, setTransfer] = useState<'sudah' | 'nanti' | null>(null)
  const [nominalDiubah, setNominalDiubah] = useState<number | null>()
  const [bukti, setBukti] = useState<Bukti | null>(null)
  const [memproses, setMemproses] = useState(false)
  const [mengirim, setMengirim] = useState(false)
  const [galat, setGalat] = useState<Galat | null>(null)
  const [selesai, setSelesai] = useState<HasilDaftar | null>(null)
  const idBukti = useId()
  const inputBukti = useRef<HTMLInputElement>(null)
  const formulir = useRef<HTMLFormElement>(null)
  const judul = useRef<HTMLHeadingElement>(null)

  const nama = orang.map((o) => o.nama)
  const hewan = jenisHewan(jenis ?? 'SAPI_A')
  const chip = chipPublik(info, hewan)
  const labelPilihan = (kode: string[]) => chip.filter((c) => kode.includes(c.kode)).map((c) => c.label)
  const rekap = rekapKuota(info, hewan, orang.map((o) => o.kode))
  const maks = jenis ? MAKS_NAMA[jenis] : 7
  const total = jenis && totalTagihan(info, jenis, nama.length)
  const gratis = jenis !== null && total === 0
  const nominal = nominalDiubah === undefined ? total : nominalDiubah // terisi total tagihan sampai pendaftar mengubahnya
  const sudah = !gratis && transfer === 'sudah'
  const galatNominal = sudah ? galatTransfer(nominal, total) : null
  const titipan = jenis === 'SAPI_B' || (jenis === 'KAMBING' && info.kambing_is_penitipan)

  // Pratinjau memegang salinan foto di memori sampai dilepas
  useEffect(() => () => { if (bukti) URL.revokeObjectURL(bukti.pratinjau) }, [bukti])

  function pindah(ke: number) {
    flushSync(() => { setLangkah(ke); setGalat(null); setBarisBaru(-1); setTerbuka(-1) })
    window.scrollTo({ top: 0 })
    judul.current?.focus({ preventScroll: true })
  }

  /** Aturannya sama dengan API; di sini supaya pendaftar tahu sebelum pindah langkah. */
  function periksa(isi: FormData): Galat | null {
    const teks = (kolom: string) => String(isi.get(kolom) ?? '').trim()
    const hpSalah = (hp: string) => { const h = rapikanHp(hp); return !h.hp || !!h.masalah }
    if (langkah === 1) {
      if (!jenis) return { di: 'paket', pesan: 'Pilih paket qurban lebih dulu.' }
      if (pendaftar.trim().length < 3) return { di: 'pendaftar', pesan: 'Isi nama pendaftar, minimal 3 huruf.' }
      if (hpSalah(teks('no_hp'))) return { di: 'hp', pesan: 'Isi nomor WhatsApp yang benar, contoh: 081234567890.' }
      if (metode === 'DIANTAR' && teks('alamat_lengkap').length < 5) return { di: 'alamat', pesan: 'Isi alamat lengkap untuk pengantaran.' }
    }
    if (langkah === 2) {
      if (nama.length > maks) return { pesan: `Paket ini maksimal ${maks} nama. Hapus ${nama.length - maks} nama, atau daftarkan sisanya di formulir terpisah.` }
      const kosong = nama.findIndex((n) => !n.trim())
      if (kosong >= 0) return { di: `nama-${kosong}`, pesan: `Isi nama Pengqurban #${kosong + 1}${nama.length > 1 ? ', atau hapus barisnya' : ''}.` }
      if (teks('no_hp_pengirim') && hpSalah(teks('no_hp_pengirim'))) return { di: 'hp-pengirim', pesan: 'Nomor HP pedagang tidak valid, contoh: 081234567890.' }
    }
    if (langkah === 3) {
      if (!gratis && !transfer) return { di: 'transfer', pesan: 'Pilih Sudah Transfer atau Transfer Nanti.' }
      if (sudah && !bukti) return { di: 'bukti', pesan: 'Sertakan foto bukti transfer, atau pilih Transfer Nanti.' }
      if (!isi.get('akad_disetujui')) return { di: 'akad', pesan: 'Centang akad lebih dulu.' }
    }
    return null
  }

  function pilihJenis(j: JenisPilihan) {
    setJenis(j)
    const ganti = jenisHewan(j) !== hewan // pilihan sapi belum tentu ada untuk kambing
    // Baris kosong yang kelebihan dibuang; nama yang sudah diketik tidak pernah dihapus diam-diam
    setOrang((p) => (p.length > MAKS_NAMA[j] ? p.filter((o, i) => i === 0 || o.nama.trim()) : p).map((o) => ganti ? { ...o, kode: [] } : o))
  }

  function hapusNama(i: number) {
    setBarisBaru(-1)
    setGalat(null)
    setTerbuka(-1)
    setOrang((p) => p.filter((_, k) => k !== i))
  }

  async function pilihBukti(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget
    const berkas = input.files?.[0]
    if (!berkas) return
    setMemproses(true)
    setGalat(null)
    try {
      const hasil = await kompresGambar(berkas)
      setBukti({ berkas: hasil, pratinjau: URL.createObjectURL(hasil) })
    } catch (err) {
      setBukti(null)
      input.value = '' // foto yang sama bisa dipilih lagi
      setGalat({ di: 'bukti', pesan: pesanError(err, 'Foto tidak bisa dibuka') })
    } finally {
      setMemproses(false)
    }
  }

  async function kirim(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (mengirim || memproses) return
    const isi = new FormData(e.currentTarget)
    const salah = periksa(isi)
    if (salah) {
      setGalat(salah)
      const el = salah.di && formulir.current?.querySelector<HTMLElement>(`[data-isian="${salah.di}"]`)
      if (el) (el.matches('input, textarea') ? el : el.querySelector<HTMLElement>('input, button'))?.focus()
      return
    }
    if (langkah < 3) { pindah(langkah + 1); return }
    isi.set('daftar_pengqurban', JSON.stringify(orang.map((o) => ({ atas_nama: o.nama, permintaan_kode: o.kode }))))
    isi.set('sudah_transfer', String(sudah))
    if (sudah && bukti) isi.set('bukti', bukti.berkas, 'bukti')
    setMengirim(true)
    setGalat(null)
    try {
      const res = await fetch(`/api/daftar/${encodeURIComponent(info.slug)}`, { method: 'POST', body: isi })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setSelesai({ ...data, pendaftar: pendaftar.trim(), permintaan: orang.map((o) => labelPilihan(o.kode)) })
      window.scrollTo({ top: 0 })
    } catch (err) {
      setGalat({ pesan: err instanceof TypeError || err instanceof SyntaxError ? 'Koneksi gagal. Isian Anda masih ada, silakan coba kirim lagi.' : pesanError(err, 'Pendaftaran gagal dikirim') })
    } finally {
      setMengirim(false)
    }
  }

  if (selesai) return (
    <TandaTerima hasil={selesai} info={info} onLagi={() => {
      setSelesai(null); setLangkah(1); setOrang([KOSONG]); setPendaftar(''); setSumber(null); setMetode('DIANTAR')
      setTransfer(null); setNominalDiubah(undefined); setBukti(null); setJenis(paket.length === 1 ? paket[0] : null)
    }} />
  )

  const tagihan = !jenis ? 'Pilih paket' : total === null ? 'Dikabari panitia' : total === 0 ? 'Tanpa biaya' : rupiah(total!)
  const isian = (di: string) => ({ 'data-isian': di, 'aria-invalid': galat?.di === di || undefined })

  // Ketiga langkah tetap terpasang dan hanya disembunyikan, jadi isian dan foto tidak hilang saat bolak-balik
  return (
    <form ref={formulir} noValidate onSubmit={kirim} onChange={() => { if (galat) setGalat(null) }} className="[&_input]:scroll-mb-40 [&_input]:text-base [&_textarea]:scroll-mb-40 [&_textarea]:text-base">
      <h1 ref={judul} tabIndex={-1} className="sr-only">Daftar Qurban, langkah {langkah} dari 3: {LANGKAH[langkah - 1]}</h1>
      <ol aria-label="Langkah pendaftaran" className="mb-2 grid grid-cols-3 gap-1.5">
        {LANGKAH.map((l, i) => (
          <li key={l} aria-current={langkah === i + 1 ? 'step' : undefined}
            className={`flex items-center gap-0.5 border-t-4 pt-1.5 text-xs font-semibold ${i < langkah ? 'border-(--primary-solid) text-primary-text' : 'border-line-strong text-muted'}`}>
            {i + 1 < langkah ? <Check size={12} aria-label="Selesai:" className="flex-shrink-0" /> : <span>{i + 1}.</span>} {l}
          </li>
        ))}
      </ol>

      <section hidden={langkah !== 1} aria-label={LANGKAH[0]} className={`${KARTU} space-y-2.5 p-3 sm:p-4`}>
        <fieldset data-isian="paket">
          <legend className={LABEL}>Pilih Paket *</legend>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3 sm:gap-2">
            {paket.map((j) => {
              const { judul, keterangan, satuan, gratis } = infoPaket(j, info.kambing_is_penitipan)
              const harga = hargaPilihan(info, j)
              return (
                <label key={j} htmlFor={`jenis-${j}`} className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-body has-checked:border-primary-line has-checked:bg-primary-soft has-checked:text-primary-text has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary">
                  <input id={`jenis-${j}`} type="radio" name="jenis_pilihan" value={j} required checked={jenis === j} onChange={() => pilihJenis(j)} className={RADIO} />
                  <span className="flex min-w-0 flex-1 items-center justify-between gap-2 sm:flex-col sm:items-start sm:gap-1">
                    <span className="min-w-0 text-xs"><span className="block text-sm font-semibold leading-tight">{judul}</span>{keterangan}</span>
                    <span className="flex-shrink-0 text-right text-sm font-bold leading-tight sm:text-left">
                      {harga === null ? 'Tanya panitia' : harga === 0 ? 'Gratis' : <>{rupiah(harga)}<span className="block text-xs font-normal">per {satuan}</span></>}
                      {harga === 0 && <span className="sr-only"> ({gratis})</span>}
                    </span>
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <Isian label="Nama Pendaftar *" name="nama_lengkap" autoComplete="name" required maxLength={150} value={pendaftar} onChange={(e) => setPendaftar(e.target.value)} {...isian('pendaftar')} />
          <Isian label="No. WhatsApp *" name="no_hp" type="tel" autoComplete="tel" required maxLength={20} placeholder="08xxxxxxxxxx" {...isian('hp')} />
        </div>
        <PilihSatu label="Pengambilan Daging" nilai={metode} onPilih={setMetode} pilihan={CARA_AMBIL} />
        <input type="hidden" name="metode_ambil" value={metode} />
        {/* disabled: alamat tidak ikut terkirim, tetapi ketikannya masih ada bila kembali memilih Diantar */}
        <div hidden={metode !== 'DIANTAR'}>
          <AreaTeks label="Alamat Lengkap *" name="alamat_lengkap" autoComplete="street-address" placeholder="Cluster atau jalan, no. rumah, RT/RW" required disabled={metode !== 'DIANTAR'} maxLength={1000} {...isian('alamat')} />
        </div>
      </section>

      <section hidden={langkah !== 2} aria-label={LANGKAH[1]} className={`${KARTU} space-y-3 p-3 sm:p-4`}>
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 text-xs text-muted">{jenis === 'KAMBING' ? 'Satu nama untuk satu ekor kambing, maksimal 5.' : 'Nama yang dibacakan saat penyembelihan, maksimal 7 untuk satu sapi.'}</p>
          <button type="button" onClick={() => { setOrang((p) => [{ ...p[0], nama: pendaftar.trim() }, ...p.slice(1)]); setGalat(null) }}
            className="min-h-11 flex-shrink-0 cursor-pointer rounded-lg px-2 text-sm font-semibold text-primary-text underline underline-offset-2 hover:bg-surface-2">Pakai nama pendaftar</button>
        </div>
        {chip.length > 0 && nama.length > 1 && (
          <p className="text-xs text-body">Ingin minta bagian (mis. {chip.slice(0, 3).map((c) => c.label).join(', ')})? Pilih lewat tombol di tiap nama.</p>
        )}
        <div role="group" aria-label="Daftar nama pengqurban" className="grid grid-cols-1 items-start gap-x-3 gap-y-2 sm:grid-cols-2">
          {orang.map(({ nama: n, kode }, i) => (
            <div key={i}>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor={`pengqurban-${i}`} className={chip.length && nama.length > 1 ? 'flex-shrink-0 text-sm font-semibold text-body' : LABEL}>Pengqurban #{i + 1}</label>
                {chip.length > 0 && nama.length > 1 && (
                  <button type="button" aria-expanded={terbuka === i} aria-controls={`permintaan-${i}`} onClick={() => setTerbuka(terbuka === i ? -1 : i)}
                    className="mb-1 inline-flex min-h-11 min-w-0 cursor-pointer items-center gap-1.5 rounded-full border border-primary-line bg-primary-soft px-3.5 text-sm font-semibold text-primary-text hover:border-primary">
                    {kode.length === 0 && <Plus size={14} aria-hidden className="flex-shrink-0" />}
                    <span className="truncate">{kode.length ? labelPilihan(kode).join(', ') : 'Minta Bagian'}</span>
                    {kode.length > 0 && <Pencil size={14} aria-hidden className="flex-shrink-0" />}
                    <span className="sr-only">{kode.length > 0 && ', ubah permintaan'} untuk Pengqurban #{i + 1}</span>
                  </button>
                )}
              </div>
              <div className="flex gap-1">
                <input id={`pengqurban-${i}`} type="text" placeholder="Fulan bin Fulan" required maxLength={150} autoComplete="off" autoFocus={i === barisBaru} value={n}
                  onChange={(e) => setOrang((p) => p.map((v, k) => k === i ? { ...v, nama: e.target.value } : v))} className={INPUT} {...isian(`nama-${i}`)} />
                {nama.length > 1 && (
                  <button type="button" aria-label={`Hapus pengqurban #${i + 1}`} onClick={() => hapusNama(i)} className={TOMBOL_IKON}><Trash2 size={18} aria-hidden /></button>
                )}
              </div>
              {chip.length > 0 && (terbuka === i || nama.length === 1) && (
                <div id={`permintaan-${i}`} className="mt-2">
                  {nama.length === 1 && <p className={LABEL}>Permintaan bagian / khusus (opsional):</p>}
                  <PilihPermintaan label={`Permintaan Pengqurban #${i + 1}`} chip={chip} nilai={kode} maks={maksPermintaan(info, hewan)}
                    onUbah={(baru) => setOrang((p) => p.map((v, k) => k === i ? { ...v, kode: baru } : v))} />
                </div>
              )}
            </div>
          ))}
        </div>
        <div role="status" className="space-y-2 empty:hidden">
          {nama.length > 1 && rekap.length > 0 && (
            <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm text-body">Rombongan ini: <strong className="text-heading">{rekap.map((r) => `${r.label} ${r.jumlah}/${r.kuota}`).join(' · ')}</strong></p>
          )}
          {rekap.filter((r) => r.jumlah > r.kuota).map((r) => (
            <p key={r.kode} className="rounded-xl border border-(--proses-line) bg-(--proses-soft) px-3 py-2 text-sm text-(--proses)">
              Kuota {r.label} per sapi {r.kuota} buah — permintaan ke-{r.kuota + 1} dst. otomatis masuk antrean cadangan{jenis === 'SAPI_A' && ' (diutamakan bila ada sisa stok sapi lain)'}.
            </p>
          ))}
        </div>
        <div className="flex gap-2 empty:hidden">
          {nama.length < maks && (
            <button type="button" onClick={() => { setBarisBaru(nama.length); setOrang([...orang, KOSONG]) }} className={`${TOMBOL.sekunder} flex-1 whitespace-nowrap px-2`}><Plus size={16} aria-hidden /> Tambah Nama</button>
          )}
          {jenis !== 'KAMBING' && nama.length < 7 && (
            <button type="button" onClick={() => { setBarisBaru(-1); setOrang([...orang, ...Array<Orang>(7 - nama.length).fill(KOSONG)]) }} className={`${TOMBOL.sekunder} flex-1 whitespace-nowrap px-2`}><Users size={16} aria-hidden /> Isi 7 Orang</button>
          )}
        </div>
        {nama.length > maks && <p role="alert" className="text-sm font-semibold text-gagal">Paket ini maksimal {maks} nama. Hapus {nama.length - maks} nama.</p>}
        {titipan && <>
          <PilihSatu label="Kedatangan Hewan (opsional)" nilai={sumber} onPilih={(s) => setSumber(s === sumber ? null : s)}
            pilihan={[{ key: 'BAWA_SENDIRI', label: 'Bawa Sendiri' }, { key: 'PEDAGANG', label: 'Dikirim Pedagang' }]} />
          <input type="hidden" name="sumber_hewan" value={sumber ?? ''} />
          {sumber === 'PEDAGANG' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Isian label="Nama Pedagang" name="nama_pengirim" maxLength={255} autoComplete="off" />
              <Isian label="No. HP Pedagang" name="no_hp_pengirim" type="tel" maxLength={20} autoComplete="off" placeholder="08xxxxxxxxxx" {...isian('hp-pengirim')} />
            </div>
          )}
        </>}
      </section>

      <section hidden={langkah !== 3} aria-label={LANGKAH[2]} className={`${KARTU} space-y-3 p-3 sm:p-4`}>
        {jenis && (
          <div className="rounded-xl bg-surface-2 px-3 py-1.5 text-sm text-body">
            <BarisRingkas label="Paket" isi={infoPaket(jenis, info.kambing_is_penitipan).judul} onUbah={() => pindah(1)} />
            <BarisRingkas label={`${nama.length} nama`} isi={orang.map((o) => o.kode.length ? `${o.nama} (${labelPilihan(o.kode).join(', ')})` : o.nama).join(', ')} onUbah={() => pindah(2)} />
            <p className="border-t border-line py-2 font-bold text-heading">{rincianTagihan(info, jenis, nama.length)}</p>
          </div>
        )}
        {gratis ? <p className="text-sm text-body">Pendaftaran ini tidak memerlukan pembayaran transfer. Langsung kirim setelah menyetujui akad.</p> : <>
          <KartuRekening info={info} />
          <div data-isian="transfer">
            <PilihSatu label="Pembayaran *" nilai={transfer} onPilih={(v) => { setTransfer(v); setGalat(null) }} pilihan={[{ key: 'sudah', label: 'Sudah Transfer' }, { key: 'nanti', label: 'Transfer Nanti' }]} />
          </div>
        </>}
        {sudah && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <IsianRupiah label="Nominal Transfer (Rp, boleh DP)" name="nominal_transfer" nilai={nominal} onUbah={setNominalDiubah} placeholder="0" galat={galatNominal} />
            <div>
              <label htmlFor={idBukti} className={LABEL}>Foto Bukti Transfer</label>
              <div className="flex gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- foto lokal, belum ada di server */}
                {bukti && <img src={bukti.pratinjau} alt="Pratinjau bukti transfer" className="h-12 w-12 flex-shrink-0 rounded-lg border border-line object-cover" />}
                <input id={idBukti} ref={inputBukti} type="file" accept="image/jpeg,image/png,image/webp" onChange={pilihBukti} disabled={memproses || mengirim} aria-describedby={`${idBukti}-p`} {...isian('bukti')}
                  className={`${INPUT} min-w-0 cursor-pointer px-2 file:mr-2 file:cursor-pointer file:rounded-lg file:border-0 file:bg-primary-soft file:px-2.5 file:py-1 file:text-sm file:font-semibold file:text-primary-text`} />
                {bukti && <button type="button" aria-label="Hapus foto" onClick={() => { setBukti(null); if (inputBukti.current) inputBukti.current.value = '' }} className={TOMBOL_IKON}><Trash2 size={18} aria-hidden /></button>}
              </div>
              <p id={`${idBukti}-p`} aria-live="polite" className="mt-1 text-xs text-muted">
                {memproses ? 'Mengecilkan foto...' : bukti ? `Foto siap dikirim (${Math.ceil(bukti.berkas.size / 1024)} KB)` : 'JPG, PNG, atau WebP. Hanya dilihat panitia.'}
              </p>
            </div>
          </div>
        )}
        <label htmlFor="akad" className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line-strong p-3 text-sm leading-snug text-body has-checked:border-primary-line has-checked:bg-primary-soft has-checked:text-primary-text">
          <input id="akad" type="checkbox" name="akad_disetujui" value="true" required className={RADIO} {...isian('akad')} />
          <span>Bismillaahirrahmaanirrahiim. Dengan mengharap ridha Allah dan pahala beribadah Qurban, saya mendaftar sebagai peng-Qurban {info.nama} dan menyatakan data yang saya tuliskan adalah benar adanya.</span>
        </label>
      </section>

      {/* Jebakan bot: tidak terlihat, tidak terjangkau Tab, dan dilewati pembaca layar */}
      <div aria-hidden className="absolute left-[-9999px] h-px w-px overflow-hidden">
        <label htmlFor="situs_web">Situs web</label>
        <input id="situs_web" name="situs_web" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 mt-2.5 border-t border-line bg-surface px-4 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2 sm:mx-0 sm:mb-4 sm:rounded-2xl sm:border">
        {galat && <p role="alert" className="mb-2 rounded-xl border border-(--gagal-line) bg-gagal-soft px-3 py-2 text-sm font-semibold text-gagal">{galat.pesan}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <p role="status" className={`flex text-sm text-body sm:w-auto sm:flex-1 sm:flex-row sm:items-baseline sm:justify-start sm:gap-2 ${langkah === 1 ? 'flex-1 flex-col leading-tight' : 'w-full items-baseline justify-between gap-2'}`}>
            Total Tagihan <strong className="text-base text-heading">{tagihan}</strong>
          </p>
          {langkah > 1 && <button type="button" disabled={mengirim} onClick={() => pindah(langkah - 1)} className={TOMBOL.sekunder}>Kembali</button>}
          <button type="submit" disabled={mengirim || memproses || (langkah === 3 && !!galatNominal)} className={`${TOMBOL.utama} flex-1 sm:flex-none sm:px-8`}>
            {mengirim ? 'Mengirim...' : langkah < 3 ? 'Lanjut' : 'Kirim Pendaftaran'}
          </button>
        </div>
      </div>
    </form>
  )
}

function BarisRingkas({ label, isi, onUbah }: { label: string; isi: string; onUbah: () => void }) {
  return (
    <div className="flex items-center gap-2">
      <p className="min-w-0 flex-1 break-words py-1.5"><span className="text-muted">{label}:</span> <strong className="font-semibold text-heading">{isi}</strong></p>
      <button type="button" onClick={onUbah} className="min-h-11 flex-shrink-0 cursor-pointer rounded-lg px-2 font-semibold text-primary-text underline underline-offset-2">Ubah<span className="sr-only"> {label}</span></button>
    </div>
  )
}
