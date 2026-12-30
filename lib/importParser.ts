// ============================================================
// lib/importParser.ts
// Parser untuk import data Qurban dari Excel / CSV
// Mendukung 2 format:
//   1. "gforms"  — export langsung dari Google Forms Pendaftaran
//   2. "simple"  — template sederhana buatan sistem
// ============================================================

import { normalisasiHp } from '@/lib/lapangan'
import type { MetodeAmbil } from '@/types'

export type ImportTipe = 'SAPI-A' | 'SAPI-B' | 'KAMBING'

export interface ImportedJamaah {
  nama_lengkap: string
  no_hp?: string
  alamat_lengkap?: string
  metode_ambil?: MetodeAmbil
  catatan_khusus?: string
}

export interface ImportedKelompok {
  tipe: ImportTipe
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
  s = s.replace(/^(tipe|type)\s+[a-c]\s*[,\s]*/gi, '').trim()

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
const POLA_TIPE_A    = /^nama peng ?q?urban tipe a\b/
const POLA_TIPE_B    = /^nama peng ?q?urban tipe b\b/
const POLA_TIPE_C    = /^nama peng ?q?urban tipe c\b/
const POLA_TIPE      = /^tipe( hewan)?$/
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
export function pisahkanDuplikat<K extends { tipe: ImportTipe; jamaahList: { nama_lengkap: string; no_hp?: string | null }[] }>(
  kelompokList: K[], terdaftar: JamaahTerdaftar[]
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
  const sisaPatungan: K['jamaahList'] = []
  let contohPatungan: K | undefined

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
    else if (k.tipe === 'SAPI-A') { sisaPatungan.push(...belum); contohPatungan = k }
    // Sapi milik satu keluarga: membuat sapi kedua untuk sisanya pasti keliru
    else peringatan.push(`Sapi B sudah terdaftar, tetapi ${belum.map(sebut).join(', ')} belum. Tambahkan lewat Data Hewan`)
  }
  for (let i = 0; i < sisaPatungan.length; i += 7)
    baru.push({ ...contohPatungan!, jamaahList: sisaPatungan.slice(i, i + 7) })

  return { baru, dilewati, peringatan }
}

// ─── Parser: Google Forms export ──────────────────────────────────────────
/**
 * Logika grouping SAPI-A:
 * - splitTipeACell() membaca setiap sel TIPE A dan memisahkan nama-nama
 *   yang digabung inline (format "1) Nama 2) Nama") atau dipisah newline
 * - Semua nama dari seluruh file dikumpul ke pool datar (flat list)
 * - Pool dibagi rata: setiap 7 nama = 1 kelompok sapi
 *
 * Catatan: nama-nama dari 1 sel yang sama sesekali bisa berada di sapi
 * berbeda jika tepat berada di perbatasan kelompok 7. Ini diterima karena
 * prioritas utama adalah setiap sapi terisi penuh 7 orang.
 */
function parseGForms(rows: Baris[]): ParseResult {
  const errors: string[] = []
  const peringatan: string[] = []
  let skippedRows = 0

  // Pool datar — semua individu SAPI-A dari seluruh file
  const sapiAPool: ImportedJamaah[] = []
  const sapiBGroups: ImportedKelompok[] = []
  const kambingList: ImportedKelompok[] = []

  const kolomPendaftar = cariKolom(rows, POLA_PENDAFTAR)
  const kolomAlamat    = cariKolom(rows, POLA_ALAMAT)
  const kolomHp        = cariKolom(rows, POLA_HP)
  // TIPE A bisa punya lebih dari satu kolom (misalnya dua pilihan harga)
  const kolomA = cariKolom(rows, POLA_TIPE_A)
  const [kolomB] = cariKolom(rows, POLA_TIPE_B)
  const [kolomC] = cariKolom(rows, POLA_TIPE_C)
  const kolomTambahan  = { metode: cariKolom(rows, POLA_METODE), catatan: cariKolom(rows, POLA_CATATAN) }

  rows.forEach((row, i) => {
    const rowNum = i + 2

    const pendaftarNama = isi(row, kolomPendaftar)
    const alamat        = isi(row, kolomAlamat)
    const rawA          = kolomA.map((k) => String(row[k] ?? '')).join('\n').trim()
    const rawB          = String(row[kolomB]         ?? '').trim()
    const rawC          = String(row[kolomC]         ?? '').trim()

    const isEmpty = (v: string) => !v || v === '.' || v === '-' || v.length < 2

    const hasA = !isEmpty(rawA)
    const hasB = !isEmpty(rawB)
    const hasC = !isEmpty(rawC)

    if (!hasA && !hasB && !hasC) { skippedRows++; return }
    const noHp = bacaHp(row, kolomHp, rowNum, peringatan)
    const namaA = hasA ? splitTipeACell(rawA) : []
    const namaB = hasB ? splitMultilineNama(rawB).slice(0, 7) : []
    const tambahan = bacaTambahan(row, kolomTambahan, rowNum, namaA.length + namaB.length + (hasC ? 1 : 0), peringatan)

    // ── TIPE A: split sel (multi-nama), masuk pool datar ─────────────────
    if (hasA) {
      if (namaA.length === 0) {
        skippedRows++
      } else {
        namaA.forEach((nama, n) => {
          sapiAPool.push({
            nama_lengkap:   nama,
            no_hp:          noHp   || undefined,
            alamat_lengkap: alamat || undefined,
            ...tambahan(n),
          })
        })
      }
    }

    // ── TIPE B: setiap baris = 1 sapi penitipan ──────────────────────────
    if (hasB) {
      const names = splitMultilineNama(rawB)
      if (names.length === 0) { skippedRows++; return }
      if (names.length > 7) {
        errors.push(
          `Baris ${rowNum}: SAPI-B "${pendaftarNama}" memiliki ${names.length} orang — hanya 7 pertama`
        )
      }
      sapiBGroups.push({
        tipe: 'SAPI-B',
        pendaftarNama,
        pendaftarHp:    noHp,
        pendaftarAlamat: alamat,
        jamaahList: names.slice(0, 7).map((n, i) => ({
          nama_lengkap:   n,
          no_hp:          noHp   || undefined,
          alamat_lengkap: alamat || undefined,
          ...tambahan(namaA.length + i),
        })),
      })
    }

    // ── TIPE C (Kambing) ──────────────────────────────────────────────────
    if (hasC) {
      const namaC = cleanNama(rawC)
      if (!namaC) { skippedRows++; return }
      kambingList.push({
        tipe: 'KAMBING',
        pendaftarNama,
        pendaftarHp:    noHp,
        pendaftarAlamat: alamat,
        jamaahList: [{
          nama_lengkap:   namaC,
          no_hp:          noHp   || undefined,
          alamat_lengkap: alamat || undefined,
          ...tambahan(namaA.length + namaB.length),
        }],
      })
    }
  })

  // ── Pecah pool datar SAPI-A → kelompok tepat 7 orang ─────────────────
  const sapiAGroups: ImportedKelompok[] = []
  for (let i = 0; i < sapiAPool.length; i += 7) {
    sapiAGroups.push({
      tipe: 'SAPI-A',
      pendaftarNama:   '',
      pendaftarHp:     '',
      pendaftarAlamat: '',
      jamaahList: sapiAPool.slice(i, i + 7),
    })
  }

  const kelompokList: ImportedKelompok[] = [
    ...sapiAGroups,
    ...sapiBGroups,
    ...kambingList,
  ]

  return { kelompokList, errors, peringatan, skippedRows, format: 'gforms' }
}

// ─── Parser: Template sederhana ───────────────────────────────────────────
function parseSimple(rows: Baris[]): ParseResult {
  const errors: string[] = []
  const peringatan: string[] = []
  let skippedRows = 0
  const kelompokList: ImportedKelompok[] = []

  const sapiAMap   = new Map<string, ImportedKelompok>()
  const sapiAOrder : string[] = []

  const kolomTipe      = cariKolom(rows, POLA_TIPE)
  const kolomNama      = [...cariKolom(rows, POLA_QURBAN), ...cariKolom(rows, /^nama( lengkap| jamaah)?$/)]
  const kolomHp        = cariKolom(rows, POLA_HP)
  const kolomAlamat    = cariKolom(rows, POLA_ALAMAT)
  const kolomPendaftar = cariKolom(rows, POLA_PENDAFTAR)
  const kolomTambahan  = { metode: cariKolom(rows, POLA_METODE), catatan: cariKolom(rows, POLA_CATATAN) }

  rows.forEach((row, i) => {
    const rowNum = i + 2

    const tipeRaw    = isi(row, kolomTipe).toUpperCase()
    const namaRaw    = isi(row, kolomNama)
    const alamat     = isi(row, kolomAlamat)
    const pendaftar  = isi(row, kolomPendaftar)

    if (!tipeRaw || !namaRaw) { skippedRows++; return }

    const tipe: ImportTipe | null =
      ['SAPI-A', 'SAPI A', 'A'].includes(tipeRaw) ? 'SAPI-A' :
      ['SAPI-B', 'SAPI B', 'B'].includes(tipeRaw) ? 'SAPI-B' :
      ['KAMBING', 'KMB', 'C'].includes(tipeRaw)   ? 'KAMBING' : null

    if (!tipe) {
      errors.push(`Baris ${rowNum}: Tipe "${tipeRaw}" tidak dikenali (gunakan SAPI-A, SAPI-B, atau KAMBING)`)
      skippedRows++
      return
    }

    const hp = bacaHp(row, kolomHp, rowNum, peringatan)
    const tambahan = bacaTambahan(row, kolomTambahan, rowNum, tipe === 'SAPI-B' ? splitMultilineNama(namaRaw).length : 1, peringatan)

    if (tipe === 'SAPI-A') {
      const nama = cleanNama(namaRaw)
      if (!nama) { skippedRows++; return }

      const groupVal = norm(pendaftar || hp)
      const groupKey = groupVal || `__row_${rowNum}`

      if (!sapiAMap.has(groupKey)) {
        sapiAMap.set(groupKey, {
          tipe: 'SAPI-A',
          pendaftarNama:   pendaftar || nama,
          pendaftarHp:     hp,
          pendaftarAlamat: alamat,
          jamaahList: [],
        })
        sapiAOrder.push(groupKey)
      }

      const grup = sapiAMap.get(groupKey)!
      if (grup.jamaahList.length >= 7) {
        errors.push(`Baris ${rowNum}: "${nama}" melebihi 7 orang di kelompok "${pendaftar || hp}" — dilewati`)
      } else {
        grup.jamaahList.push({
          nama_lengkap:   nama,
          no_hp:          hp     || undefined,
          alamat_lengkap: alamat || undefined,
          ...tambahan(0),
        })
      }

    } else if (tipe === 'SAPI-B') {
      const names = splitMultilineNama(namaRaw)
      if (names.length === 0) { skippedRows++; return }
      if (names.length > 7) {
        errors.push(`Baris ${rowNum}: SAPI-B "${pendaftar}" memiliki ${names.length} orang — hanya 7 pertama`)
      }
      kelompokList.push({
        tipe: 'SAPI-B',
        pendaftarNama:   pendaftar,
        pendaftarHp:     hp,
        pendaftarAlamat: alamat,
        jamaahList: names.slice(0, 7).map((n, i) => ({
          nama_lengkap:   n,
          no_hp:          hp     || undefined,
          alamat_lengkap: alamat || undefined,
          ...tambahan(i),
        })),
      })

    } else {
      const nama = cleanNama(namaRaw)
      if (!nama) { skippedRows++; return }
      kelompokList.push({
        tipe: 'KAMBING',
        pendaftarNama:   pendaftar || nama,
        pendaftarHp:     hp,
        pendaftarAlamat: alamat,
        jamaahList: [{ nama_lengkap: nama, no_hp: hp || undefined, alamat_lengkap: alamat || undefined, ...tambahan(0) }],
      })
    }
  })

  for (const key of sapiAOrder) kelompokList.unshift(sapiAMap.get(key)!)

  kelompokList.sort((a, b) => {
    const order: Record<ImportTipe, number> = { 'SAPI-A': 0, 'SAPI-B': 1, 'KAMBING': 2 }
    return order[a.tipe] - order[b.tipe]
  })

  return { kelompokList, errors, peringatan, skippedRows, format: 'simple' }
}

// ─── Entry point utama ────────────────────────────────────────────────────
export function detectAndParse(rows: Baris[]): ParseResult {
  if (!rows || rows.length === 0) {
    return {
      kelompokList: [],
      errors: ['File kosong atau tidak ada baris data.'],
      peringatan: [],
      skippedRows: 0,
      format: 'unknown',
    }
  }

  if ([POLA_TIPE_A, POLA_TIPE_B, POLA_TIPE_C].some((p) => cariKolom(rows, p).length)) return parseGForms(rows)
  if (cariKolom(rows, POLA_TIPE).length) return parseSimple(rows)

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
