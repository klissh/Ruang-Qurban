// ============================================================
// lib/importParser.ts
// Parser untuk import data Qurban dari Excel / CSV
// Mendukung 2 format:
//   1. "gforms"  — export langsung dari Google Forms Pendaftaran
//   2. "simple"  — template sederhana buatan sistem
// ============================================================

import { normalisasiHp } from '@/lib/lapangan'
import type { MetodeAmbil, Paket } from '@/types'

export type PaketImpor = Pick<Paket, 'kode_huruf' | 'pola_paket' | 'nama' | 'aktif'>

export interface ImportedJamaah {
  nama_lengkap: string
  no_hp?: string
  alamat_lengkap?: string
  metode_ambil?: MetodeAmbil
  catatan_khusus?: string
}

export interface ImportedKelompok {
  tipe: string // huruf paketnya
  pendaftarNama: string
  pendaftarHp: string
  pendaftarAlamat: string
  jamaahList: ImportedJamaah[]
}

export interface ParseResult {
  kelompokList: ImportedKelompok[]
  errors: string[]
  /** Data tetap diimpor, tetapi perlu dilihat panitia */
  peringatan: string[]
  skippedRows: number
  format: 'gforms' | 'simple' | 'unknown'
}

// ─── Helpers ──────────────────────────────────────────────────────────────

/**
 * Bersihkan satu nama dari prefix seperti:
 * "1.", "2.", "1)", "2)", "TIPE A,", "Type B", "(Ahmad bin ...)", dll.
 */
export function cleanNama(raw: string | null | undefined): string {
  if (!raw) return ''
  let s = String(raw).trim()
  if (!s || s === '.' || s === '-' || s === '(-)') return ''

  // Hapus prefix "TIPE A," / "TIPE B," / "Type A," (case insensitive)
  s = s.replace(/^(tipe|type)\s+[a-z]\s*[,\s]+/gi, '').trim()

  // Hapus prefix angka: "1.", "2.", "1)", "2)" — termasuk yang dengan spasi
  s = s.replace(/^\d+\s*[.)]\s*/g, '').trim()

  // Hapus tanda kurung jika seluruh string dibungkus "( ... )"
  if (s.startsWith('(') && s.endsWith(')')) {
    s = s.slice(1, -1).trim()
  } else {
    s = s.replace(/^\(\s*/, '').replace(/\)\s*$/, '').trim()
  }

  // Hapus koma di akhir
  s = s.replace(/,\s*$/, '').trim()

  return s
}

/**
 * Split sel TIPE A yang mungkin berisi beberapa nama dalam 1 sel:
 *   - Separator 1: newline (\n) — dari Alt+Enter di Excel
 *   - Separator 2: marker angka inline — spasi + "2. Nama" atau "2) Nama"
 *
 * Contoh:
 *   "1) JONI WARMAN BIN AMIR 2) ALMH. SYAM SINAR BINTI HAMZAH"
 *   → ["JONI WARMAN BIN AMIR", "ALMH. SYAM SINAR BINTI HAMZAH"]
 *
 *   "Risnawati binti Rustam Ibrahim 2. Raihan Mufadhdhol 3. Nadira meuthia"
 *   → ["Risnawati binti Rustam Ibrahim", "Raihan Mufadhdhol", "Nadira meuthia"]
 *
 *   "Adi Rasidi bin Sanusi" (single, tanpa angka)
 *   → ["Adi Rasidi bin Sanusi"]
 */
function splitTipeACell(raw: string): string[] {
  if (!raw || !raw.trim()) return []

  const results: string[] = []

  // Pecah dulu berdasarkan newline
  const lines = raw.split('\n').map((l) => l.trim()).filter((l) => l.length > 0)

  for (const line of lines) {
    // Cek apakah baris mengandung marker angka inline:
    // whitespace + digit(s) + ")" atau "." + whitespace
    // Misal: " 2) " atau " 2. " di tengah string
    if (/\s\d+[.)]\s/.test(line)) {
      // Pecah tepat sebelum setiap marker angka
      // Lookahead: \d+[.)] diikuti whitespace, didahului whitespace
      const parts = line.split(/\s+(?=\d+[.)]\s)/)
      for (const part of parts) {
        const cleaned = cleanNama(part.trim())
        if (cleaned.length >= 2) results.push(cleaned)
      }
    } else {
      // Baris tunggal — satu nama saja
      const cleaned = cleanNama(line)
      if (cleaned.length >= 2) results.push(cleaned)
    }
  }

  return results
}

/**
 * Pecah sel multi-baris TIPE B menjadi array nama.
 * Pisahan: newline (\n). Setiap baris dibersihkan via cleanNama.
 */
function splitMultilineNama(raw: string): string[] {
  if (!raw || raw.trim() === '.' || raw.trim() === '-') return []
  return raw
    .split('\n')
    .map((line) => cleanNama(line.trim()))
    .filter((n) => n.length >= 2)
}

/** Normalisasi string untuk perbandingan */
function norm(s: string | null | undefined): string {
  return (s ?? '').toLowerCase().trim().replace(/\s+/g, ' ')
}

// ─── Pencocokan judul kolom ───────────────────────────────────────────────
// Judul diseragamkan dulu (huruf kecil, tanda baca dan spasi ganda jadi satu spasi), jadi
// "No. WA aktif ", "no wa aktif", dan "NO.  WA AKTIF" dianggap sama.
const POLA_PENDAFTAR = /^nama (lengkap )?pendaftar\b/
const POLA_ALAMAT    = /^alamat\b(?!.*\be ?mail\b)/
const POLA_HP        = /^((no|nomor|nomer) (\w+ )?)?(hp|wa|whats ?app|telp|tlp|telepon|telephone|handphone|ponsel)\b/
// Hanya awalannya: harga dan keterangan di belakangnya berubah tiap tahun
const POLA_QURBAN    = /^nama peng ?q?urban\b/
const POLA_QURBAN_TIPE = /^nama peng ?q?urban tipe ([a-z])\b/
const POLA_TIPE      = /^(tipe|paket)( hewan)?$/
// Opsional, dan harus persis: pertanyaan formulir yang kebetulan diawali "Catatan" tidak ikut terbaca
const POLA_CATATAN   = /^(catatan( khusus| tambahan| permintaan)?|permintaan( khusus| bagian)?)$/
const POLA_METODE    = /^(metode|cara) (ambil|pengambilan)( daging)?$/

type Baris = Record<string, unknown>

const seragamkanJudul = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** Dari semua baris: sel kosong bisa membuat kolom tidak muncul di baris pertama. */
const semuaKolom = (rows: Baris[]) => [...new Set(rows.flatMap((r) => Object.keys(r)))]

const cariKolom = (rows: Baris[], pola: RegExp) => semuaKolom(rows).filter((k) => pola.test(seragamkanJudul(k)))

/** Isi kolom pertama yang tidak kosong. */
const isi = (row: Baris, kolom: string[]) =>
  kolom.map((k) => String(row[k] ?? '').trim()).find(Boolean) ?? ''

// ─── Paket ────────────────────────────────────────────────────────────────
/** Berkas lama hanya menulis "Kambing": paket kambing yang sedang ditawarkan, atau C, atau D. */
const kambingUmum = (paket: PaketImpor[]) => {
  const kambing = paket.filter((p) => p.pola_paket.startsWith('KAMBING'))
  return kambing.find((p) => p.aktif) ?? kambing[0]
}

/** Paket dari tulisan di kolom Tipe: "Sapi E", "SAPI-E", "E", "Kambing F", "KMB-F", atau "Tipe E — Sapi Limousin" dari hasil ekspor. */
export function cariPaket<P extends PaketImpor>(paket: P[], tulisan: string): P | undefined {
  const teks = seragamkanJudul(tulisan).toUpperCase().replace(/^TIPE ([A-Z])\b.*/, '$1')
  if (/^(KAMBING|KMB|DOMBA)$/.test(teks)) return kambingUmum(paket) as P | undefined
  const [, jenis, huruf] = /^(?:(SAPI|KAMBING|KMB|DOMBA) )?([A-Z])$/.exec(teks) ?? []
  const cocok = paket.find((p) => p.kode_huruf === huruf)
  return cocok && (!jenis || cocok.pola_paket.startsWith(jenis === 'SAPI' ? 'SAPI' : 'KAMBING')) ? cocok : undefined
}

// ─── Nomor HP ─────────────────────────────────────────────────────────────
const hpValid = (s: string) => /^62[2-9]\d{7,11}$/.test(normalisasiHp(s))
const hpLokal = (s: string) => '0' + normalisasiHp(s).slice(2)

/** Rapikan nomor HP jadi 08xxx. Yang tidak dikenali tetap disimpan supaya bisa diperbaiki panitia. */
export function rapikanHp(mentah: string): { hp: string; masalah?: string } {
  const s = mentah.trim()
  if (!s || /^[-.]+$/.test(s)) return { hp: '' }
  if (!/\d/.test(s)) return { hp: '', masalah: `"${s}" bukan nomor HP, dikosongkan` }
  // Tanpa huruf: "0812 atau 0813" tidak boleh terbaca sebagai satu nomor
  if (!/[a-z]/i.test(s) && hpValid(s)) return { hp: hpLokal(s) }

  const nomor = s.split(/[/,;&|\n]|[a-z]+|\s+(?=(?:\+?62|0)\s*8)/i).filter(hpValid)
  if (nomor.length > 1) return { hp: hpLokal(nomor[0]), masalah: `"${s}" berisi ${nomor.length} nomor, yang dipakai ${hpLokal(nomor[0])}` }
  if (nomor.length === 1) return { hp: hpLokal(nomor[0]) }
  return { hp: s.slice(0, 20), masalah: `nomor HP "${s}" tampak salah, periksa lagi` }
}

function bacaHp(row: Baris, kolom: string[], rowNum: number, peringatan: string[]): string {
  const { hp, masalah } = rapikanHp(isi(row, kolom))
  if (masalah) peringatan.push(`Baris ${rowNum}: ${masalah}`)
  return hp
}

// ─── Metode ambil & permintaan khusus (kolom opsional) ────────────────────
/** Data tambahan untuk tiap nama di satu baris. Tanpa kedua kolom itu hasilnya kosong, sama seperti berkas lama. */
function bacaTambahan(row: Baris, kolom: { metode: string[]; catatan: string[] }, rowNum: number, jumlahNama: number, peringatan: string[]) {
  const tulisan = isi(row, kolom.metode)
  const metode: MetodeAmbil | undefined =
    /sedekah|sodaqoh|infa[qk]/i.test(tulisan) ? 'DISEDEKAHKAN' :
    /ambil/i.test(tulisan) ? 'AMBIL_SENDIRI' :
    /antar|kirim/i.test(tulisan) ? 'DIANTAR' : undefined
  if (tulisan && !metode && !/^[-.]+$/.test(tulisan)) peringatan.push(`Baris ${rowNum}: metode ambil "${tulisan}" tidak dikenali, dianggap Diantar Kurir`)

  const mentah = isi(row, kolom.catatan)
  const catatan = /^[-.]*$/.test(mentah) ? '' : mentah.slice(0, 500)
  if (mentah.length > 500) peringatan.push(`Baris ${rowNum}: permintaan khusus dipotong menjadi 500 karakter`)
  if (catatan && jumlahNama > 1) peringatan.push(`Baris ${rowNum}: permintaan khusus dipasang pada nama pertama saja, pindahkan lewat Data Hewan bila perlu`)
  return (indeks: number) => ({
    ...(metode && { metode_ambil: metode }),
    // Satu permintaan untuk satu baris: kepala sapi yang sama tidak boleh tercetak di tujuh label
    ...(catatan && indeks === 0 && { catatan_khusus: catatan }),
  })
}

// ─── Duplikat ─────────────────────────────────────────────────────────────
export interface JamaahTerdaftar { tipe: string; nama_lengkap: string; no_hp: string | null }

const kunciOrang = (j: { nama_lengkap: string; no_hp?: string | null }) =>
  `${norm(j.nama_lengkap)}|${j.no_hp ? normalisasiHp(j.no_hp) : ''}`

const sebut = (j: { nama_lengkap: string; no_hp?: string | null }) => j.nama_lengkap + (j.no_hp ? ` (${j.no_hp})` : '')

/**
 * Buang jamaah yang sudah terdaftar pada tipe yang sama (nama dan HP sama), sebanyak yang sudah ada:
 * satu orang boleh mengambil dua bagian, jadi kembar di dalam berkas hanya diperingatkan.
 */
export function pisahkanDuplikat<K extends { tipe: string; jamaahList: { nama_lengkap: string; no_hp?: string | null }[] }>(
  kelompokList: K[], terdaftar: JamaahTerdaftar[], paket: PaketImpor[]
): { baru: K[]; dilewati: string[]; peringatan: string[] } {
  const hitung = (daftar: string[]) => {
    const m = new Map<string, number>()
    for (const k of daftar) m.set(k, (m.get(k) ?? 0) + 1)
    return m
  }
  const sisa = hitung(terdaftar.map((j) => `${j.tipe}|${kunciOrang(j)}`))
  const orangLama = new Set(terdaftar.map(kunciOrang))
  // Impor lama bisa kehilangan nomor HP; nama saja tidak cukup untuk memastikan orangnya sama
  const lamaTanpaHp = new Set(terdaftar.filter((j) => !j.no_hp).map((j) => norm(j.nama_lengkap)))
  const dilewati: string[] = []
  const peringatan: string[] = []

  const orang = kelompokList.flatMap((k) => k.jamaahList)
  for (const [kunci, n] of hitung(orang.map(kunciOrang)))
    if (n > 1) peringatan.push(`${sebut(orang.find((j) => kunciOrang(j) === kunci)!)} tercantum ${n} kali di berkas ini`)

  const baru: K[] = []
  // Sisa sapi patungan yang sebagian anggotanya sudah terdaftar digabung lagi supaya tidak jadi sapi berisi 1 orang
  const sisaPatungan = new Map<string, { contoh: K; orang: K['jamaahList'] }>()
  const patungan = new Set(paket.filter((p) => p.pola_paket === 'SAPI_MASJID').map((p) => p.kode_huruf))

  for (const k of kelompokList) {
    const lama = k.jamaahList.filter((j) => {
      const kunci = `${k.tipe}|${kunciOrang(j)}`
      const n = sisa.get(kunci) ?? 0
      if (n > 0) sisa.set(kunci, n - 1)
      return n > 0
    })
    const belum = k.jamaahList.filter((j) => !lama.includes(j))
    dilewati.push(...lama.map(sebut))
    for (const j of belum) {
      const alasan = orangLama.has(kunciOrang(j)) ? 'sudah terdaftar di hewan lain'
        : lamaTanpaHp.has(norm(j.nama_lengkap)) ? 'mirip data lama yang tanpa nomor HP' : null
      if (alasan) peringatan.push(`${sebut(j)} ${alasan}, tetap diimpor`)
    }

    if (!belum.length) continue
    if (!lama.length) baru.push(k)
    else if (patungan.has(k.tipe)) sisaPatungan.set(k.tipe, { contoh: k, orang: [...sisaPatungan.get(k.tipe)?.orang ?? [], ...belum] })
    // Sapi milik satu keluarga: membuat sapi kedua untuk sisanya pasti keliru
    else peringatan.push(`Sapi ${k.tipe} sudah terdaftar, tetapi ${belum.map(sebut).join(', ')} belum. Tambahkan lewat Data Hewan`)
  }
  for (const { contoh, orang } of sisaPatungan.values()) for (let i = 0; i < orang.length; i += 7)
    baru.push({ ...contoh, jamaahList: orang.slice(i, i + 7) })

  return { baru, dilewati, peringatan }
}

// ─── Nama per paket ───────────────────────────────────────────────────────
/** Nama di satu sel, menurut cara paketnya menampung orang. */
function namaDiSel(p: PaketImpor, sel: string): string[] {
  if (p.pola_paket === 'SAPI_MASJID') return splitTipeACell(sel)
  if (p.pola_paket === 'SAPI_TITIP') return splitMultilineNama(sel)
  const nama = cleanNama(sel)
  return nama ? [nama] : []
}

/** Paling banyak 7 nama per sapi titipan; sisanya dilaporkan. */
function batasiTitipan(p: PaketImpor, nama: string[], pendaftar: string, rowNum: number, errors: string[]): string[] {
  if (p.pola_paket !== 'SAPI_TITIP' || nama.length <= 7) return nama
  errors.push(`Baris ${rowNum}: Sapi ${p.kode_huruf} "${pendaftar}" memiliki ${nama.length} orang — hanya 7 pertama`)
  return nama.slice(0, 7)
}

const urutkan = (list: ImportedKelompok[], paket: PaketImpor[]) => {
  const urut = new Map(paket.map((p, i) => [p.kode_huruf, i]))
  return list.sort((a, b) => urut.get(a.tipe)! - urut.get(b.tipe)!)
}

// ─── Parser: Google Forms export ──────────────────────────────────────────
/**
 * Satu kolom per paket ("Nama Peng-Qurban TIPE A …"). Semua nama paket sapi patungan dikumpulkan
 * lalu dibagi 7 orang per sapi, supaya setiap sapi terisi penuh; nama dari satu sel bisa jatuh
 * di dua sapi bila tepat di perbatasan. Sapi titipan: satu sel satu sapi. Kambing: satu sel satu ekor.
 */
function parseGForms(rows: Baris[], paket: PaketImpor[]): ParseResult {
  const errors: string[] = []
  const peringatan: string[] = []
  let skippedRows = 0
  const pool = new Map<string, ImportedJamaah[]>()
  const kelompokList: ImportedKelompok[] = []

  const kolomPendaftar = cariKolom(rows, POLA_PENDAFTAR)
  const kolomAlamat    = cariKolom(rows, POLA_ALAMAT)
  const kolomHp        = cariKolom(rows, POLA_HP)
  const kolomTambahan  = { metode: cariKolom(rows, POLA_METODE), catatan: cariKolom(rows, POLA_CATATAN) }

  // Satu paket bisa punya lebih dari satu kolom (misalnya dua pilihan harga)
  const kolomPaket = new Map<PaketImpor, string[]>()
  for (const kolom of cariKolom(rows, POLA_QURBAN_TIPE)) {
    const judul = seragamkanJudul(kolom)
    const huruf = POLA_QURBAN_TIPE.exec(judul)![1].toUpperCase()
    let p = paket.find((x) => x.kode_huruf === huruf)
    // Formulir lama memakai TIPE C untuk kambing titipan, yang sekarang menjadi paket D
    if (huruf === 'C' && /[nt]itip/.test(judul) && !(p && judul.includes(seragamkanJudul(p.nama)))) {
      const titip = paket.filter((x) => x.pola_paket === 'KAMBING_TITIP')
      p = titip.find((x) => x.aktif) ?? titip[0] ?? p
    }
    if (p) kolomPaket.set(p, [...kolomPaket.get(p) ?? [], kolom])
    else errors.push(`Kolom "${kolom}" dilewati: masjid ini tidak punya paket Tipe ${huruf}`)
  }

  rows.forEach((row, i) => {
    const rowNum = i + 2
    const pendaftarNama = isi(row, kolomPendaftar)
    const alamat        = isi(row, kolomAlamat)
    const terisi = [...kolomPaket].flatMap(([p, kolom]) => {
      const sel = kolom.map((k) => String(row[k] ?? '')).join('\n').trim()
      const nama = sel.length < 2 ? [] : batasiTitipan(p, namaDiSel(p, sel), pendaftarNama, rowNum, errors)
      return nama.length ? [{ p, nama }] : []
    })
    if (!terisi.length) { skippedRows++; return }

    const noHp = bacaHp(row, kolomHp, rowNum, peringatan)
    const tambahan = bacaTambahan(row, kolomTambahan, rowNum, terisi.reduce((n, t) => n + t.nama.length, 0), peringatan)
    let urut = 0
    for (const { p, nama } of terisi) {
      const jamaahList = nama.map((n): ImportedJamaah => ({
        nama_lengkap: n, no_hp: noHp || undefined, alamat_lengkap: alamat || undefined, ...tambahan(urut++),
      }))
      if (p.pola_paket === 'SAPI_MASJID') pool.set(p.kode_huruf, [...pool.get(p.kode_huruf) ?? [], ...jamaahList])
      else kelompokList.push({ tipe: p.kode_huruf, pendaftarNama, pendaftarHp: noHp, pendaftarAlamat: alamat, jamaahList })
    }
  })

  for (const [tipe, orang] of pool) for (let i = 0; i < orang.length; i += 7)
    kelompokList.push({ tipe, pendaftarNama: '', pendaftarHp: '', pendaftarAlamat: '', jamaahList: orang.slice(i, i + 7) })

  return { kelompokList: urutkan(kelompokList, paket), errors, peringatan, skippedRows, format: 'gforms' }
}

// ─── Parser: Template sederhana ───────────────────────────────────────────
function parseSimple(rows: Baris[], paket: PaketImpor[]): ParseResult {
  const errors: string[] = []
  const peringatan: string[] = []
  let skippedRows = 0
  const kelompokList: ImportedKelompok[] = []
  // Sapi patungan: pendaftar yang sama masuk satu sapi
  const rombongan = new Map<string, ImportedKelompok>()

  const kolomTipe      = cariKolom(rows, POLA_TIPE)
  const kolomNama      = [...cariKolom(rows, POLA_QURBAN), ...cariKolom(rows, /^nama( lengkap| jamaah)?$/)]
  const kolomHp        = cariKolom(rows, POLA_HP)
  const kolomAlamat    = cariKolom(rows, POLA_ALAMAT)
  const kolomPendaftar = cariKolom(rows, POLA_PENDAFTAR)
  const kolomTambahan  = { metode: cariKolom(rows, POLA_METODE), catatan: cariKolom(rows, POLA_CATATAN) }

  rows.forEach((row, i) => {
    const rowNum = i + 2
    const tipeRaw   = isi(row, kolomTipe)
    const namaRaw   = isi(row, kolomNama)
    const alamat    = isi(row, kolomAlamat)
    const pendaftar = isi(row, kolomPendaftar)
    if (!tipeRaw || !namaRaw) { skippedRows++; return }

    const p = cariPaket(paket, tipeRaw)
    if (!p) {
      errors.push(`Baris ${rowNum}: Tipe "${tipeRaw}" tidak dikenali (gunakan ${paket.map((x) => `${x.pola_paket.startsWith('SAPI') ? 'Sapi' : 'Kambing'} ${x.kode_huruf}`).join(', ')})`)
      skippedRows++
      return
    }
    const satuNama = p.pola_paket !== 'SAPI_TITIP'
    const nama = satuNama ? [cleanNama(namaRaw)].filter(Boolean) : batasiTitipan(p, splitMultilineNama(namaRaw), pendaftar, rowNum, errors)
    if (!nama.length) { skippedRows++; return }

    const hp = bacaHp(row, kolomHp, rowNum, peringatan)
    const tambahan = bacaTambahan(row, kolomTambahan, rowNum, nama.length, peringatan)
    const jamaahList = nama.map((n, i): ImportedJamaah => ({ nama_lengkap: n, no_hp: hp || undefined, alamat_lengkap: alamat || undefined, ...tambahan(i) }))
    const kelompok = { tipe: p.kode_huruf, pendaftarNama: pendaftar || (satuNama ? nama[0] : ''), pendaftarHp: hp, pendaftarAlamat: alamat, jamaahList }

    const kunci = `${p.kode_huruf}|${norm(pendaftar || hp)}`
    const grup = p.pola_paket === 'SAPI_MASJID' && (pendaftar || hp) ? rombongan.get(kunci) : undefined
    if (grup && grup.jamaahList.length >= 7) errors.push(`Baris ${rowNum}: "${nama[0]}" melebihi 7 orang di kelompok "${pendaftar || hp}" — dilewati`)
    else if (grup) grup.jamaahList.push(...jamaahList)
    else { rombongan.set(kunci, kelompok); kelompokList.push(kelompok) }
  })

  return { kelompokList: urutkan(kelompokList, paket), errors, peringatan, skippedRows, format: 'simple' }
}

// ─── Entry point utama ────────────────────────────────────────────────────
/** `paket` = semua paket masjid, termasuk yang sedang dimatikan, urut tampil. */
export function detectAndParse(rows: Baris[], paket: PaketImpor[]): ParseResult {
  if (!rows || rows.length === 0) {
    return {
      kelompokList: [],
      errors: ['File kosong atau tidak ada baris data.'],
      peringatan: [],
      skippedRows: 0,
      format: 'unknown',
    }
  }

  if (cariKolom(rows, POLA_QURBAN_TIPE).length) return parseGForms(rows, paket)
  if (cariKolom(rows, POLA_TIPE).length) return parseSimple(rows, paket)

  return {
    kelompokList: [],
    errors: [
      'Format file tidak dikenali. Gunakan template yang tersedia atau export langsung dari Google Forms.',
    ],
    peringatan: [],
    skippedRows: rows.length,
    format: 'unknown',
  }
}
