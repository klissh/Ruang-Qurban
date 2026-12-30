import type { BagianHewan, MetodeAmbil, Permintaan, StatusAntar, StatusBayar, StatusHewan, StatusPenerimaan } from '@/types'

// Satu sumber nama dan warna status untuk seluruh UI. Nilai enum di database tidak berubah.
// Warna hanya empat: slate = belum mulai, amber = berjalan, emerald = beres, rose = gagal.

export interface Nada { color: string; bg: string; border: string; dot: string }

const nada = (nama: string): Nada => ({
  color: `var(--${nama})`, bg: `var(--${nama}-soft)`, border: `var(--${nama}-line)`, dot: `var(--${nama}-dot)`,
})
const IDLE = nada('idle')
const PROSES = nada('proses')
const SELESAI = nada('selesai')
const GAGAL = nada('gagal')

export const STATUS_CONFIG: Record<StatusHewan, Nada & { label: string; labelShort: string; step: number }> = {
  TERDAFTAR:         { ...IDLE,    step: 1, label: 'Terdaftar',              labelShort: 'Terdaftar' },
  SAMPAI_MASJID:     { ...PROSES,  step: 2, label: 'Hewan Sampai Masjid',    labelShort: 'Sampai Masjid' },
  MENUNGGU_SEMBELIH: { ...PROSES,  step: 3, label: 'Menunggu Penyembelihan', labelShort: 'Menunggu' },
  DIPANGGIL:         { ...PROSES,  step: 4, label: 'Dipanggil ke Area Sembelih', labelShort: 'Dipanggil' },
  SEDANG_DISEMBELIH: { ...PROSES,  step: 5, label: 'Sedang Disembelih',      labelShort: 'Disembelih' },
  SUDAH_DISEMBELIH:  { ...PROSES,  step: 6, label: 'Sudah Disembelih',       labelShort: 'Sudah Disembelih' },
  PENGULITAN:        { ...PROSES,  step: 7, label: 'Pengulitan & Belah Empat', labelShort: 'Pengulitan' },
  PENCACAHAN:        { ...PROSES,  step: 8, label: 'Proses Pencacahan',      labelShort: 'Pencacahan' },
  PACKING:           { ...PROSES,  step: 9, label: 'Proses Packing',         labelShort: 'Packing' },
  SELESAI:           { ...SELESAI, step: 10, label: 'Siap Distribusi',        labelShort: 'Siap Distribusi' },
}

export const STATUS_ANTAR_CONFIG: Record<StatusAntar, Nada & { label: string }> = {
  BELUM_DIANTAR:  { ...IDLE,    label: 'Belum Diantar' },
  SEDANG_DIANTAR: { ...PROSES,  label: 'Sedang Diantar' },
  SUDAH_DIANTAR:  { ...SELESAI, label: 'Sudah Diterima' },
  GAGAL_DIANTAR:  { ...GAGAL,   label: 'Gagal Diantar' },
}

export const PENERIMAAN_CONFIG: Record<StatusPenerimaan, Nada & { label: string }> = {
  BELUM_TIBA:       { ...IDLE,    label: 'Belum Check-In' },
  TERVERIFIKASI:    { ...SELESAI, label: 'Tiba & Cocok' },
  PERLU_KONFIRMASI: { ...PROSES,  label: 'Perlu Konfirmasi' },
  SALAH_ALAMAT:     { ...GAGAL,   label: 'Salah Alamat' },
}

export const BAYAR_CONFIG: Record<StatusBayar, Nada & { label: string }> = {
  LUNAS:       { ...SELESAI, label: 'Lunas' },
  DP:          { ...PROSES,  label: 'DP' },
  BELUM_BAYAR: { ...IDLE,    label: 'Belum' },
}

/** Dari hewan sendiri, masih antre, atau dari sisa sapi lain (biru, supaya petugas tahu harus mengambilnya di sapi mana). */
export const PERMINTAAN_NADA: Record<Permintaan['status'], Nada> = {
  TERKONFIRMASI: SELESAI, CADANGAN: PROSES, TERPENUHI_SURPLUS: nada('titip'),
}

export const BAGIAN_LABEL: Record<BagianHewan, string> = {
  kepala: 'Kepala', kaki: 'Kaki', buntut: 'Buntut', kulit_jeroan: 'Kulit/Jeroan', karkas: 'Karkas',
}

export const METODE_AMBIL: Record<MetodeAmbil, { label: string; cetak: string }> = {
  DIANTAR:       { label: 'Diantar Kurir', cetak: 'ANTAR' },
  AMBIL_SENDIRI: { label: 'Ambil Sendiri', cetak: 'AMBIL SENDIRI' },
  DISEDEKAHKAN:  { label: 'Disedekahkan',  cetak: 'SEDEKAH' },
}
