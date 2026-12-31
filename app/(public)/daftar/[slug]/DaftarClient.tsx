'use client'

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { Check, Hourglass, Plus, Trash2, TriangleAlert, Users } from 'lucide-react'
import { AreaTeks, Isian, IsianRupiah, PilihSatu } from '@/components/ui/kontrol'
import { INPUT, KARTU, LABEL, TOMBOL, TOMBOL_IKON } from '@/components/ui/gaya'
import PilihPermintaan, { KotakStatus } from '@/components/permintaan/PilihPermintaan'
import { bacaDraf, hapusDraf, simpanDraf, type Draf, type Langkah } from '@/lib/drafDaftar'
import { pesanError } from '@/lib/errors'
import { rapikanHp } from '@/lib/importParser'
import { kompresGambar } from '@/lib/kompresGambar'
import { namaPaket } from '@/lib/paket'
import { galatTransfer, jatahDaging, rincianTagihan, rupiah, totalTagihan } from '@/lib/pendaftaran'
import { chipPublik, maksPermintaan, type Pengajuan, pengajuanPerOrang, rekapKuota } from '@/lib/permintaan'
import type { InfoDaftar, ItemPermintaan, MetodeAmbil, Paket, SumberHewan } from '@/types'
import TandaTerima, { DaftarPengajuan, KeteranganAntre, KartuRekening, type HasilDaftar } from './TandaTerima'

const RADIO = 'h-5 w-5 flex-shrink-0 accent-(--primary-solid)'
const JUDUL_LANGKAH: Record<Langkah, string> = { paket: 'Paket & Kontak', nama: 'Nama Qurban', bagian: 'Permintaan', bayar: 'Bayar & Kirim' }
const CARA_AMBIL: { key: MetodeAmbil; label: string }[] = [{ key: 'DIANTAR', label: 'Diantar' }, { key: 'AMBIL_SENDIRI', label: 'Ambil Sendiri' }, { key: 'DISEDEKAHKAN', label: 'Sedekah' }]

/** `di` = penanda data-isian yang perlu diperbaiki, supaya fokus langsung ke sana. */
interface Galat { pesan: string; di?: string }
interface Bukti { berkas: Blob; pratinjau: string }
interface Orang { nama: string; kode: string[] }
const KOSONG: Orang = { nama: '', kode: [] }

const tanpaLangganan = () => () => {}

/** Pendaftaran berikutnya dimulai dari formulir yang benar-benar baru. Draf baru bisa dibaca di browser, jadi formulirnya dipasang ulang sekali bila ada. */
export default function DaftarClient({ info }: { info: InfoDaftar }) {
  const [ke, setKe] = useState(0)
  const diBrowser = useSyncExternalStore(tanpaLangganan, () => true, () => false)
  // Hanya dibaca sekali, saat halaman dibuka: info tidak berubah selama halaman terbuka
  const draf = useMemo(() => diBrowser && ke === 0 ? bacaDraf(info) : null, [diBrowser, ke, info])
  return <Formulir key={`${ke}${draf ? '-draf' : ''}`} info={info} draf={draf} onLagi={() => setKe(ke + 1)} />
}

function Formulir({ info, draf, onLagi }: { info: InfoDaftar; draf: Draf | null; onLagi: () => void }) {
  const [kunci] = useState(() => draf?.kunci ?? globalThis.crypto?.randomUUID?.()) // tidak ada di halaman tanpa HTTPS
  const [pulih, setPulih] = useState(!!draf)
  const [langkah, setLangkah] = useState<Langkah>(draf?.langkah ?? 'paket')
  const [idPaket, setIdPaket] = useState(draf ? draf.idPaket : info.paket.length === 1 ? info.paket[0].id : null)
  const [orang, setOrang] = useState(draf?.orang ?? [KOSONG])
  const [minta, setMinta] = useState<boolean | null>(draf?.minta ?? null) // jawaban pertanyaan permintaan di langkah nama
  const [barisBaru, setBarisBaru] = useState(-1)
  const [pendaftar, setPendaftar] = useState(draf?.pendaftar ?? '')
  const [hp, setHp] = useState(draf?.hp ?? '')
  const [alamat, setAlamat] = useState(draf?.alamat ?? '')
  const [sumber, setSumber] = useState<SumberHewan | null>(draf?.sumber ?? null)
  const [pengirim, setPengirim] = useState(draf?.pengirim ?? '')
  const [hpPengirim, setHpPengirim] = useState(draf?.hpPengirim ?? '')
  const [metode, setMetode] = useState<MetodeAmbil>(draf?.metode ?? 'DIANTAR')
  const [transfer, setTransfer] = useState<'sudah' | 'nanti' | null>(draf?.transfer ?? null)
  const [nominalDiubah, setNominalDiubah] = useState<number | null | undefined>(draf?.nominalDiubah)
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
  const paket = info.paket.find((p) => p.id === idPaket) ?? null
  const hewan = paket?.jenis_hewan ?? 'SAPI'
  const kambing = hewan === 'KAMBING'
  const chip = chipPublik(info, hewan)
  const [bagianHewan, aktivitas] = [chip.filter((c) => c.punya_kuota), chip.filter((c) => !c.punya_kuota)]
  const contohBagian = bagianHewan.slice(0, 3).map((c) => c.label).join(', ')
  const contohAktivitas = aktivitas.slice(0, 2).map((c) => c.label).join(', ')
  const tanya = !aktivitas.length ? { judul: 'permintaan bagian hewan', contoh: `Contoh: ${contohBagian}`, benda: 'bagian' }
    : !bagianHewan.length ? { judul: 'permintaan aktivitas atau pengolahan khusus', contoh: `Contoh: ${contohAktivitas}`, benda: 'aktivitas' }
      : { judul: 'permintaan bagian hewan atau aktivitas khusus', contoh: `Bagian hewan (${contohBagian}) atau aktivitas/lainnya (${contohAktivitas})`, benda: 'bagian atau aktivitas' }
  const adaMinta = minta === true && chip.length > 0
  const urutan: Langkah[] = adaMinta ? ['paket', 'nama', 'bagian', 'bayar'] : ['paket', 'nama', 'bayar']
  const posisi = urutan.indexOf(langkah)
  const pengajuan = pengajuanPerOrang(info, hewan, orang.map((o) => o.kode))
  const adaPengajuan = pengajuan.flat().some((p) => p.berkuota)
  const rekap = rekapKuota(info, hewan, orang.map((o) => o.kode))
  const maks = paket?.max_slot ?? 7
  const total = paket && totalTagihan(paket, nama.length)
  const gratis = total === 0
  const nominal = nominalDiubah === undefined ? total : nominalDiubah // terisi total tagihan sampai pendaftar mengubahnya
  const sudah = !gratis && transfer === 'sudah'
  const galatNominal = sudah ? galatTransfer(nominal, total) : null

  // Pratinjau memegang salinan foto di memori sampai dilepas
  useEffect(() => () => { if (bukti) URL.revokeObjectURL(bukti.pratinjau) }, [bukti])

  const berisi = !selesai && [pendaftar, hp, alamat, ...nama].some((t) => t.trim())
  useEffect(() => {
    if (berisi) simpanDraf(info.slug, { kunci, langkah, idPaket, orang, minta, pendaftar, hp, alamat, sumber, pengirim, hpPengirim, metode, transfer, nominalDiubah })
  }, [berisi, info.slug, kunci, langkah, idPaket, orang, minta, pendaftar, hp, alamat, sumber, pengirim, hpPengirim, metode, transfer, nominalDiubah])
  useEffect(() => {
    if (!berisi) return
    const tutup = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', tutup)
    return () => window.removeEventListener('beforeunload', tutup)
  }, [berisi])

  function tampil(ke: Langkah) {
    flushSync(() => { setLangkah(ke); setGalat(null); setBarisBaru(-1); setPulih(false) })
    window.scrollTo({ top: 0 })
    judul.current?.focus({ preventScroll: true })
  }

  // Tiap langkah punya satu catatan riwayat browser, jadi tombol Back HP mundur satu langkah dan bukan keluar dari formulir
  function maju(ke: Langkah) {
    window.history.pushState({ langkahDaftar: ke }, '')
    tampil(ke)
  }
  const mundur = (ke: Langkah) => window.history.go(urutan.indexOf(ke) - posisi) // layarnya diganti oleh popstate di bawah
  useEffect(() => {
    // Draf dibuka dari tautan baru: riwayat langkah sebelumnya belum ada
    if (!draf || (window.history.state?.langkahDaftar ?? 'paket') === draf.langkah) return
    const semua: Langkah[] = draf.minta ? ['paket', 'nama', 'bagian', 'bayar'] : ['paket', 'nama', 'bayar']
    window.history.replaceState({ langkahDaftar: 'paket' }, '')
    for (const l of semua.slice(1, semua.indexOf(draf.langkah) + 1)) window.history.pushState({ langkahDaftar: l }, '')
  }, [draf])
  /** Aturannya sama dengan API; di sini supaya pendaftar tahu sebelum pindah langkah. */
  function periksa(isi: FormData): Galat | null {
    const teks = (kolom: string) => String(isi.get(kolom) ?? '').trim()
    const hpSalah = (hp: string) => { const h = rapikanHp(hp); return !h.hp || !!h.masalah }
    if (langkah === 'paket') {
      if (!paket) return { di: 'paket', pesan: 'Pilih paket qurban lebih dulu.' }
      if (pendaftar.trim().length < 3) return { di: 'pendaftar', pesan: 'Isi nama pendaftar, minimal 3 huruf.' }
      if (hpSalah(teks('no_hp'))) return { di: 'hp', pesan: 'Isi nomor WhatsApp yang benar, contoh: 081234567890.' }
      if (metode === 'DIANTAR' && teks('alamat_lengkap').length < 5) return { di: 'alamat', pesan: 'Isi alamat lengkap untuk pengantaran.' }
    }
    if (langkah === 'nama') {
      const kosong = nama.findIndex((n) => !n.trim())
      if (kosong >= 0) return { di: `nama-${kosong}`, pesan: kambing ? 'Isi nama pengqurban.' : `Isi nama Pengqurban #${kosong + 1}${nama.length > 1 ? ', atau hapus barisnya' : ''}.` }
      if (teks('no_hp_pengirim') && hpSalah(teks('no_hp_pengirim'))) return { di: 'hp-pengirim', pesan: 'Nomor HP pedagang tidak valid, contoh: 081234567890.' }
      if (chip.length > 0 && minta === null) return { di: 'minta', pesan: 'Pilih Tidak Ada, atau Ya bila ada permintaan.' }
    }
    if (langkah === 'bayar') {
      if (!gratis && !transfer) return { di: 'transfer', pesan: 'Pilih Sudah Transfer atau Transfer Nanti.' }
      if (sudah && !bukti) return { di: 'bukti', pesan: 'Sertakan foto bukti transfer, atau pilih Transfer Nanti.' }
      if (!isi.get('akad_disetujui')) return { di: 'akad', pesan: 'Centang akad lebih dulu.' }
    }
    return null
  }

  /** "Tidak Ada" membatalkan pilihan yang sempat dibuat sebelumnya. */
  function batalkanBilaTidakAda() {
    if (langkah === 'nama' && !adaMinta) setOrang((p) => p.map((o) => ({ ...o, kode: [] })))
  }

  useEffect(() => {
    const alamatIni = window.location.pathname
    const saatPindah = () => {
      if (selesai || window.location.pathname !== alamatIni) return
      const ke = urutan.indexOf(window.history.state?.langkahDaftar ?? 'paket')
      if (ke === posisi) return
      if (ke >= 0 && ke < posisi) { tampil(urutan[ke]); return }
      // Tombol Forward: aturannya sama dengan tombol Lanjut, satu langkah demi satu langkah
      const salah = ke !== posisi + 1 ? { pesan: 'Tekan Lanjut untuk meneruskan.' } : formulir.current && periksa(new FormData(formulir.current))
      if (!salah) { batalkanBilaTidakAda(); tampil(urutan[ke]); return }
      window.history.go(ke > posisi ? posisi - ke : -1)
      setGalat(salah)
    }
    window.addEventListener('popstate', saatPindah)
    return () => window.removeEventListener('popstate', saatPindah)
  })

  function pilihPaket(p: Paket) {
    setIdPaket(p.id)
    const ganti = p.jenis_hewan !== hewan // pilihan sapi belum tentu ada untuk kambing
    if (ganti) setMinta(null)
    setOrang((lama) => lama.slice(0, p.max_slot).map((o) => ganti ? { ...o, kode: [] } : o)) // kambing: satu nama per formulir
  }

  function hapusNama(i: number) {
    setBarisBaru(-1)
    setGalat(null)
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
    if (langkah !== 'bayar') {
      batalkanBilaTidakAda()
      maju(urutan[posisi + 1])
      return
    }
    isi.set('daftar_pengqurban', JSON.stringify(orang.map((o) => ({ atas_nama: o.nama, permintaan_kode: o.kode }))))
    isi.set('sudah_transfer', String(sudah))
    if (kunci) isi.set('idempotency_key', kunci)
    if (sudah && bukti) isi.set('bukti', bukti.berkas, 'bukti')
    setMengirim(true)
    setGalat(null)
    try {
      const res = await fetch(`/api/daftar/${encodeURIComponent(info.slug)}`, { method: 'POST', body: isi })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      hapusDraf(info.slug)
      setSelesai({ ...data, pendaftar: pendaftar.trim(), permintaan: pengajuan, jatah: paket && jatahDaging(paket) })
      window.history.go(-posisi) // formulir berikutnya mulai lagi dari riwayat langkah pertama
      window.scrollTo({ top: 0 })
    } catch (err) {
      setGalat({ pesan: err instanceof TypeError || err instanceof SyntaxError ? 'Koneksi gagal. Isian Anda masih ada, silakan coba kirim lagi.' : pesanError(err, 'Pendaftaran gagal dikirim') })
    } finally {
      setMengirim(false)
    }
  }

  if (selesai) return (
    <TandaTerima hasil={selesai} info={info} onLagi={onLagi} />
  )

  const tagihan = total === null ? 'Pilih paket' : total === 0 ? 'Tanpa biaya' : rupiah(total)
  // Lebih dari empat paket dikelompokkan supaya sapi dan kambing tidak bercampur
  const kelompok: [string | null, Paket[]][] = info.paket.length > 4
    ? [['Paket Sapi', info.paket.filter((p) => p.jenis_hewan === 'SAPI')], ['Paket Kambing / Domba', info.paket.filter((p) => p.jenis_hewan === 'KAMBING')]]
    : [[null, info.paket]]
  const isian = (di: string) => ({ 'data-isian': di, 'aria-invalid': galat?.di === di || undefined })

  // Semua langkah tetap terpasang dan hanya disembunyikan, jadi isian dan foto tidak hilang saat bolak-balik
  return (
    <form ref={formulir} noValidate onSubmit={kirim} onChange={() => { if (galat) setGalat(null) }} className={`${galat ? 'pb-48' : 'pb-32 sm:pb-28'} [&_input]:scroll-mb-40 [&_input]:text-base [&_textarea]:scroll-mb-40 [&_textarea]:text-base`}>
      <h1 ref={judul} tabIndex={-1} className="sr-only">Daftar Qurban, langkah {posisi + 1} dari {urutan.length}: {JUDUL_LANGKAH[langkah]}</h1>
      <ol aria-label="Langkah pendaftaran" className={`mb-2 grid gap-1.5 ${adaMinta ? 'grid-cols-[1fr_1fr_1.2fr_1fr] sm:grid-cols-4' : 'grid-cols-3'}`}>
        {urutan.map((l, i) => (
          <li key={l} aria-current={langkah === l ? 'step' : undefined}
            className={`flex items-center gap-0.5 border-t-4 pt-1.5 text-xs font-semibold ${i <= posisi ? 'border-(--primary-solid) text-primary-text' : 'border-line-strong text-muted'}`}>
            {i < posisi ? <Check size={12} aria-label="Selesai:" className="flex-shrink-0" /> : <span>{i + 1}.</span>} {JUDUL_LANGKAH[l]}
          </li>
        ))}
      </ol>
      {pulih && (
        <p role="status" className="mb-2 rounded-xl border border-primary-line bg-primary-soft px-3.5 py-2.5 text-sm text-primary-text">
          Isian Anda sebelumnya sudah dipulihkan.{langkah === 'bayar' && !gratis && transfer !== 'nanti' && ' Bila sudah transfer, pilih ulang foto buktinya.'}
        </p>
      )}

      <section hidden={langkah !== 'paket'} aria-label={JUDUL_LANGKAH.paket} className={`${KARTU} space-y-2.5 p-3 sm:p-4`}>
        <fieldset data-isian="paket">
          <legend className={LABEL}>Pilih Paket *</legend>
          <div className="space-y-3">
            {kelompok.map(([judul, isi]) => isi.length > 0 && (
              <div key={judul} role={judul ? 'group' : undefined} aria-label={judul ?? undefined}>
                {judul && <h3 className="mb-1.5 text-sm font-bold text-heading">{judul}</h3>}
                <div className={`grid grid-cols-1 gap-1.5 sm:gap-2 ${isi.length === 1 && !judul ? '' : isi.length === 3 && !judul ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                  {isi.map((p) => {
                    const jatah = jatahDaging(p)
                    return (
                      <label key={p.id} htmlFor={`paket-${p.id}`} className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-body has-checked:border-primary-line has-checked:bg-primary-soft has-checked:text-primary-text has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary">
                        <input id={`paket-${p.id}`} type="radio" name="id_paket" value={p.id} required checked={idPaket === p.id} onChange={() => pilihPaket(p)} className={RADIO} />
                        <span className="flex min-w-0 flex-1 items-center justify-between gap-2 sm:flex-col sm:items-start sm:gap-1">
                          <span className="min-w-0 break-words text-xs">
                            <span className="mb-1 inline-block rounded-md border border-current px-1.5 text-[11px] font-bold leading-4">Tipe {p.kode_huruf}</span>
                            <span className="block text-sm font-semibold leading-tight">{p.nama}</span>{p.deskripsi}
                            {jatah && <span className="mt-1 line-clamp-3 whitespace-pre-line text-sm font-semibold leading-snug">Jatah: {jatah}</span>}
                          </span>
                          <span className="flex-shrink-0 text-right text-sm font-bold leading-tight sm:text-left">
                            {p.harga === 0 ? 'Gratis' : <>{rupiah(p.harga)}<span className="block text-xs font-normal">per {p.model_harga === 'PER_ORANG' ? 'orang' : 'ekor'}</span></>}
                          </span>
                        </span>
                      </label>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <Isian label="Nama Pendaftar *" name="nama_lengkap" autoComplete="name" required maxLength={150} value={pendaftar} onChange={(e) => setPendaftar(e.target.value)} {...isian('pendaftar')} />
          <Isian label="No. WhatsApp *" name="no_hp" type="tel" autoComplete="tel" required maxLength={20} placeholder="08xxxxxxxxxx" value={hp} onChange={(e) => setHp(e.target.value)} {...isian('hp')} />
        </div>
        <PilihSatu label="Pengambilan Daging" nilai={metode} onPilih={setMetode} pilihan={CARA_AMBIL} />
        <input type="hidden" name="metode_ambil" value={metode} />
        {/* disabled: alamat tidak ikut terkirim, tetapi ketikannya masih ada bila kembali memilih Diantar */}
        <div hidden={metode !== 'DIANTAR'}>
          <AreaTeks label="Alamat Lengkap *" name="alamat_lengkap" autoComplete="street-address" placeholder="Cluster atau jalan, no. rumah, RT/RW" required disabled={metode !== 'DIANTAR'} maxLength={1000} value={alamat} onChange={(e) => setAlamat(e.target.value)} {...isian('alamat')} />
        </div>
      </section>

      <section hidden={langkah !== 'nama'} aria-label={JUDUL_LANGKAH.nama} className={`${KARTU} space-y-3 p-3 sm:p-4`}>
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 text-xs text-muted">{kambing ? '1 ekor kambing untuk 1 nama pengqurban (atas nama diri sendiri atau keluarga).' : 'Nama yang dibacakan saat penyembelihan, maksimal 7 untuk satu sapi.'}</p>
          <button type="button" onClick={() => { setOrang((p) => [{ ...p[0], nama: pendaftar.trim() }, ...p.slice(1)]); setGalat(null) }}
            className="min-h-11 flex-shrink-0 cursor-pointer rounded-lg px-2 text-sm font-semibold text-primary-text underline underline-offset-2 hover:bg-surface-2">Pakai nama pendaftar</button>
        </div>
        <div role="group" aria-label="Daftar nama pengqurban" className="grid grid-cols-1 items-start gap-x-3 gap-y-2 sm:grid-cols-2">
          {orang.map(({ nama: n }, i) => (
            <div key={i}>
              <label htmlFor={`pengqurban-${i}`} className={LABEL}>{kambing ? 'Nama Pengqurban *' : `Pengqurban #${i + 1}`}</label>
              <div className="flex gap-1">
                <input id={`pengqurban-${i}`} type="text" placeholder="Fulan bin Fulan" required maxLength={150} autoComplete="off" autoFocus={i === barisBaru} value={n}
                  onChange={(e) => setOrang((p) => p.map((v, k) => k === i ? { ...v, nama: e.target.value } : v))} className={INPUT} {...isian(`nama-${i}`)} />
                {nama.length > 1 && (
                  <button type="button" aria-label={`Hapus pengqurban #${i + 1}`} onClick={() => hapusNama(i)} className={TOMBOL_IKON}><Trash2 size={18} aria-hidden /></button>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="flex gap-2 empty:hidden">
          {nama.length < maks && (
            <button type="button" onClick={() => { setBarisBaru(nama.length); setOrang([...orang, KOSONG]) }} className={`${TOMBOL.sekunder} flex-1 whitespace-nowrap px-2`}><Plus size={16} aria-hidden /> Tambah Nama</button>
          )}
          {maks === 7 && nama.length < 7 && (
            <button type="button" onClick={() => { setBarisBaru(-1); setOrang([...orang, ...Array<Orang>(7 - nama.length).fill(KOSONG)]) }} className={`${TOMBOL.sekunder} flex-1 whitespace-nowrap px-2`}><Users size={16} aria-hidden /> Isi 7 Orang</button>
          )}
        </div>
        {paket?.butuh_kedatangan && <>
          <PilihSatu label="Kedatangan Hewan (opsional)" nilai={sumber} onPilih={(s) => setSumber(s === sumber ? null : s)}
            pilihan={[{ key: 'BAWA_SENDIRI', label: 'Bawa Sendiri' }, { key: 'PEDAGANG', label: 'Dikirim Pedagang' }]} />
          <input type="hidden" name="sumber_hewan" value={sumber ?? ''} />
          {sumber === 'PEDAGANG' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Isian label="Nama Pedagang" name="nama_pengirim" maxLength={255} autoComplete="off" value={pengirim} onChange={(e) => setPengirim(e.target.value)} />
              <Isian label="No. HP Pedagang" name="no_hp_pengirim" type="tel" maxLength={20} autoComplete="off" placeholder="08xxxxxxxxxx" value={hpPengirim} onChange={(e) => setHpPengirim(e.target.value)} {...isian('hp-pengirim')} />
            </div>
          )}
        </>}
        {chip.length > 0 && (
          <fieldset data-isian="minta" className="border-t border-line pt-3">
            <legend className="float-left w-full text-base font-bold text-heading">Apakah ada {tanya.judul}?</legend>
            <p className="clear-both pb-2 text-sm text-muted">{tanya.contoh} — opsional</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {([[false, 'Tidak Ada', 'Langsung lanjut ke pembayaran'], [true, 'Ya, Pilih Permintaan', `Pilih ${tanya.benda} ${kambing ? 'yang diinginkan untuk kambing ini' : nama.length > 1 ? 'untuk masing-masing nama' : 'yang diinginkan'}`]] as const).map(([nilai, judul, isi]) => (
                <label key={judul} htmlFor={`minta-${nilai}`} className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-body has-checked:border-primary-line has-checked:bg-primary-soft has-checked:text-primary-text has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary">
                  <input id={`minta-${nilai}`} type="radio" name="ada_permintaan" checked={minta === nilai} onChange={() => setMinta(nilai)} className={RADIO} />
                  <span className="min-w-0 text-sm"><span className="block text-base font-bold leading-tight">{judul}</span>{isi}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </section>

      {adaMinta && paket && (
        <section hidden={langkah !== 'bagian'} aria-label={JUDUL_LANGKAH.bagian} className="space-y-3">
          {kambing
            ? <p role="note" className="rounded-2xl border border-primary-line bg-primary-soft px-3.5 py-3 text-sm text-primary-text">Permintaan {bagianHewan.length > 0 && 'bagian '}untuk kambing Anda mengikuti ketentuan pemotongan panitia.</p>
            : bagianHewan.length > 0 && <PentingDiketahui bagian={bagianHewan} berbagi={paket.ikut_surplus} />}
          {orang.map(({ nama: n, kode }, i) => (
            <div key={i} className={`${KARTU} p-3 sm:p-4`}>
              <h2 className="mb-3 flex items-start gap-2 border-b border-slate-100 pb-2.5 text-base font-bold leading-6 text-heading dark:border-slate-800">
                {nama.length > 1 && <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-3 text-xs">{i + 1}</span>}
                <span className="min-w-0 break-words">{n.trim()}</span>
              </h2>
              <PilihPermintaan label={`Permintaan ${n.trim()}`} chip={chip} nilai={kode} maks={maksPermintaan(info, hewan)} antre={kambing ? undefined : pengajuan[i].filter((p) => p.tunggu).map((p) => p.kode)}
                onUbah={(baru) => setOrang((p) => p.map((v, k) => k === i ? { ...v, kode: baru } : v))}>
                <KeteranganPilihan daftar={pengajuan[i]} />
              </PilihPermintaan>
            </div>
          ))}
          {nama.length > 1 && rekap.length > 0 && (
            <div role="status" className={`${KARTU} p-3 text-sm sm:p-4`}>
              <p className="font-bold text-heading">Ringkasan permintaan rombongan ini</p>
              <ul className="mt-1 divide-y divide-line">
                {rekap.map((r) => (
                  <li key={r.kode} className="py-1.5 text-body">
                    {r.label} — {r.jumlah} dipilih · batas {r.kuota}/sapi{r.jumlah > r.kuota && <strong className="whitespace-nowrap text-(--proses)"> → {r.jumlah - r.kuota} Daftar Tunggu</strong>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <section hidden={langkah !== 'bayar'} aria-label={JUDUL_LANGKAH.bayar} className={`${KARTU} space-y-3 p-3 sm:p-4`}>
        {paket && (
          <div>
            <h2 className="mb-1.5 text-base font-bold text-heading">Cek ulang data Anda</h2>
            <div className="divide-y divide-line rounded-xl bg-surface-2 px-3 text-sm text-body">
              <CekUlang label="Paket" onUbah={() => mundur('paket')}>
                <strong className="text-heading">{namaPaket(paket)}</strong>
                {jatahDaging(paket) && <span className="block whitespace-pre-line">Jatah daging: {jatahDaging(paket)}</span>}
              </CekUlang>
              <CekUlang label="Pendaftar" onUbah={() => mundur('paket')}>
                <strong className="text-heading">{pendaftar.trim()}</strong>
                <span className="block">WhatsApp: {hp.trim()}</span>
                <span className="block">Daging: {CARA_AMBIL.find((c) => c.key === metode)?.label}{metode === 'DIANTAR' && `, ${alamat.trim()}`}</span>
              </CekUlang>
              <CekUlang label="Nama Pengqurban" onUbah={() => mundur('nama')}>
                <ol className={`space-y-1.5 font-semibold text-heading ${kambing ? '' : 'list-decimal pl-5'}`}>
                  {orang.map((o, i) => <li key={i} className="break-words">{o.nama.trim()}<DaftarPengajuan nama={o.nama.trim()} isi={pengajuan[i]} /></li>)}
                </ol>
                <KeteranganAntre permintaan={pengajuan} />
              </CekUlang>
              <div className="py-2.5"><h3 className="text-muted">Total Tagihan</h3><p className="text-base font-bold text-heading">{rincianTagihan(paket, nama.length).replaceAll('Rp ', 'Rp\u00a0')}</p></div>
            </div>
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
          <span>Bismillaahirrahmaanirrahiim. Dengan mengharap ridha Allah dan pahala beribadah Qurban, saya mendaftar sebagai peng-Qurban {info.nama} dan menyatakan data yang saya tuliskan adalah benar adanya.{adaPengajuan && <strong className="mt-2 block">Saya juga memahami bahwa permintaan bagian khusus bersifat pengajuan sesuai urutan dan ketersediaan kuota panitia, bukan jaminan pasti dapat.</strong>}</span>
        </label>
      </section>

      {/* Jebakan bot: tidak terlihat, tidak terjangkau Tab, dan dilewati pembaca layar */}
      <div aria-hidden className="absolute left-[-9999px] h-px w-px overflow-hidden">
        <label htmlFor="situs_web">Situs web</label>
        <input id="situs_web" name="situs_web" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      {/* Ruang di bawah isi disediakan pb-* pada <form>, jadi baris terakhir selalu bisa digulir ke atas bar ini */}
      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2">
        <div className="mx-auto max-w-2xl px-4">
          {galat && <p role="alert" className="mb-2 rounded-xl border border-(--gagal-line) bg-gagal-soft px-3 py-2 text-sm font-semibold text-gagal">{galat.pesan}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <p role="status" className="flex w-full items-baseline justify-between gap-2 whitespace-nowrap text-sm leading-tight text-body sm:w-auto sm:flex-1 sm:justify-start">
              Total Tagihan <strong className="text-base text-heading">{tagihan}</strong>
            </p>
            {posisi > 0 && <button type="button" disabled={mengirim} onClick={() => mundur(urutan[posisi - 1])} className={`${TOMBOL.sekunder} whitespace-nowrap px-3`}>Kembali{langkah === 'bagian' && <span className="max-sm:sr-only"> ke Nama</span>}</button>}
            <button type="submit" disabled={mengirim || memproses || (langkah === 'bayar' && !!galatNominal)} className={`${TOMBOL.utama} flex-1 whitespace-nowrap px-3 sm:flex-none sm:px-8`}>
              {mengirim ? 'Mengirim...' : langkah === 'bayar' ? 'Kirim Pendaftaran' : langkah === 'bagian' ? 'Lanjut ke Pembayaran' : 'Lanjut'}
            </button>
          </div>
        </div>
      </div>
    </form>
  )
}

function CekUlang({ label, onUbah, children }: { label: string; onUbah: () => void; children: React.ReactNode }) {
  return (
    <div className="break-words py-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-muted">{label}</h3>
        <button type="button" onClick={onUbah} className="-my-3 -mr-2 min-h-11 flex-shrink-0 cursor-pointer rounded-lg px-2 text-sm font-semibold text-primary-text underline underline-offset-2">Ubah<span className="sr-only"> {label}</span></button>
      </div>
      {children}
    </div>
  )
}

/** Status pilihan satu orang, di bawah chip agar chipnya tidak terdorong. Aktivitas disebut terpisah supaya tidak terbaca ikut antre. */
function KeteranganPilihan({ daftar }: { daftar: Pengajuan[] }) {
  const sebut = (isi: Pengajuan[]) => isi.map((p) => p.label).join(', ')
  const bagian = sebut(daftar.filter((p) => p.berkuota && !p.tunggu))
  const antre = sebut(daftar.filter((p) => p.tunggu))
  const aktivitas = sebut(daftar.filter((p) => !p.berkuota))
  return (
    <p aria-live="polite" className="mt-3 min-h-[20px] break-words text-xs leading-5 text-muted">
      {!daftar.length && 'Belum ada pilihan'}
      {bagian && <span className="font-medium text-primary-text">Bagian: {bagian}</span>}
      {antre && <>{bagian && ' · '}<span className="font-semibold text-(--proses)"><Hourglass size={12} aria-hidden className="mr-1 inline align-[-1px]" />Daftar tunggu (belum tentu dapat): {antre}</span></>}
      {aktivitas && <>{(bagian || antre) && ' · '}<span className="font-medium text-(--titip)">Aktivitas/lainnya: {aktivitas}</span></>}
    </p>
  )
}

/** Dibaca sebelum memilih, juga oleh pendaftar tunggal. Khusus sapi yang punya bagian berkuota; angkanya dari katalog masjid. */
function PentingDiketahui({ bagian, berbagi }: { bagian: ItemPermintaan[]; berbagi: boolean }) {
  return (
    <div role="note" className="rounded-2xl border border-(--proses-line) bg-(--proses-soft) p-3 text-sm text-(--proses)">
      <p className="flex items-start gap-2">
        <TriangleAlert size={18} aria-hidden className="mt-0.5 flex-shrink-0" />
        <span className="min-w-0">
          <strong>Permintaan bagian adalah pengajuan, bukan jaminan pasti dapat.</strong> 1 sapi hanya punya {bagian.slice(0, 3).map((c) => `${c.kuota_per_hewan} ${c.label}`).join(', ')}. Yang melebihi jatah masuk Daftar Tunggu dan bisa tidak kebagian{berbagi
            ? ' bila stok masjid habis.'
            : ', karena bagiannya hanya dari sapi titipan itu sendiri.' /* tidak pernah memakai sisa sapi lain */}
        </span>
      </p>
      <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 border-t border-(--proses-line) pt-2 text-xs font-semibold">
        <span className="inline-flex items-center gap-1.5 text-primary-text"><KotakStatus status="dipilih" /> Hijau: Pengajuan</span>
        <span className="inline-flex items-center gap-1.5"><KotakStatus status="antre" /> Kuning: Daftar Tunggu</span>
      </p>
    </div>
  )
}
