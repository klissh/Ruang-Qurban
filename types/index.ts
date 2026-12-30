// ============================================================
// PORTAL TRACKING QURBAN — Type Definitions
// ============================================================

export type Role = 'SUPER_ADMIN' | 'ADMIN_PENDAFTARAN' | 'PETUGAS_LAPANGAN'

export type JenisHewan = 'SAPI' | 'KAMBING'

export type StatusHewan =
  | 'TERDAFTAR'
  | 'SAMPAI_MASJID'
  | 'MENUNGGU_SEMBELIH'
  | 'DIPANGGIL'
  | 'SEDANG_DISEMBELIH'
  | 'SUDAH_DISEMBELIH'
  | 'PENGULITAN'
  | 'PENCACAHAN'
  | 'PACKING'
  | 'SELESAI'

export type StatusAntar =
  | 'BELUM_DIANTAR'
  | 'SEDANG_DIANTAR'
  | 'SUDAH_DIANTAR'
  | 'GAGAL_DIANTAR'

export type MetodeAmbil = 'DIANTAR' | 'AMBIL_SENDIRI' | 'DISEDEKAHKAN'

export type SumberHewan = 'PEDAGANG' | 'BAWA_SENDIRI'

export type StatusPenerimaan = 'BELUM_TIBA' | 'TERVERIFIKASI' | 'PERLU_KONFIRMASI' | 'SALAH_ALAMAT'

export interface Kurir {
  id: string
  nama: string
  no_hp: string | null
}

export type StatusPeriode = 'aktif' | 'arsip'

// ============================================================
// Database Row Types
// ============================================================

// Periode, Hewan, Jamaah: hanya kolom yang diambil halaman, supaya data yang dikirim ke HP tetap kecil

export interface Periode {
  id: string
  tahun: number
  nama_event: string | null
  status: StatusPeriode
  diarsipkan_pada: string | null
}

export interface Workspace {
  id: string
  nama: string
  logo_url: string | null
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export interface Profile {
  id: string
  id_workspace: string | null
  nama_lengkap: string
  role: Role
  created_at: string
  updated_at: string
}

export interface Hewan {
  id: string
  kode_resi: string        // SAPI-A01 (internal, untuk panitia)
  kode_publik: string      // X7KQ-2M9R (acak, untuk jamaah)
  jenis_hewan: JenisHewan
  status: StatusHewan
  qr_token: string         // isi QR di tag kalung dan tag bagian
}

/** Catatan check-in saat hewan tiba di masjid */
export interface Penerimaan {
  sumber_hewan: SumberHewan | null
  status_penerimaan: StatusPenerimaan
  nama_pengirim: string | null
  no_hp_pengirim: string | null
  ciri_fisik: string | null
  nametag_terpasang: boolean
  waktu_tiba: string | null
  diterima_oleh: string | null
}

export interface Jamaah {
  id: string
  id_hewan: string | null
  nama_lengkap: string
  atas_nama: string | null   // nama keluarga jika mewakili
  no_hp: string | null
  alamat_lengkap: string | null
  kode_jamaah: string | null   // SAPI-A01-3; diisi trigger DB dan tidak bergeser selama di hewan yang sama
  metode_ambil: MetodeAmbil
  catatan_khusus: string | null   // permintaan bagian, mis. "1 kaki & buntut"
  qr_token: string                // isi QR di label kantong
}

export type StatusBayar = 'BELUM_BAYAR' | 'DP' | 'LUNAS'

/** Pembayaran jamaah, dalam rupiah utuh */
export interface Bayar {
  nominal_tagihan: number
  nominal_terbayar: number
  status_bayar: StatusBayar
  diverifikasi_oleh: string | null
}

export const JENIS_PILIHAN = ['SAPI_A', 'SAPI_B', 'KAMBING'] as const
export type JenisPilihan = (typeof JENIS_PILIHAN)[number]
export type StatusPendaftaran = 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK'

/** Pengaturan pendaftaran online milik masjid. Harga null = belum diatur. */
export interface PengaturanDaftar {
  pendaftaran_dibuka: boolean
  harga_sapi_a: number | null
  harga_sapi_b: number | null
  harga_kambing: number | null
  info_rekening: string | null
  catatan_pendaftaran: string | null
}

/** Jawaban GET /api/daftar/[slug]: satu-satunya data masjid yang boleh dilihat publik */
export interface InfoDaftar extends PengaturanDaftar {
  nama: string
  slug: string
  periode_aktif: boolean
}

export interface PendaftaranMasuk {
  id: string
  kode_pendaftaran: string
  jenis_pilihan: JenisPilihan
  nama_lengkap: string
  atas_nama: string | null
  no_hp: string
  alamat_lengkap: string | null
  metode_ambil: MetodeAmbil
  catatan_khusus: string | null
  nominal_transfer: number
  bukti_bayar_path: string | null
  status: StatusPendaftaran
  alasan_tolak: string | null
  diproses_nama: string | null
  diproses_pada: string | null
  created_at: string
}

/** Bagian yang dipisah dan diberi tag di station Pengulitan */
export const BAGIAN_HEWAN = ['kepala', 'kaki', 'buntut', 'kulit_jeroan', 'karkas'] as const
export type BagianHewan = (typeof BAGIAN_HEWAN)[number]

interface HewanQr extends Pick<Hewan, 'id' | 'kode_resi' | 'jenis_hewan' | 'status'> {
  bagian_terverifikasi: Record<BagianHewan, boolean>
  dipanggil_pada: string | null
}

export interface JamaahQr extends Pick<Jamaah, 'id' | 'kode_jamaah' | 'nama_lengkap' | 'atas_nama' | 'metode_ambil' | 'catatan_khusus'> {
  status_antar: StatusAntar
  waktu_antar: string | null
  diantar_oleh: string | null
  sudah_dipacking: boolean
  waktu_packing: string | null
  dipacking_oleh: string | null
  no_hp?: string | null           // hanya untuk petugas pengantaran atau data hewan
  alamat_lengkap?: string | null
}

/** Jawaban /api/qr/resolve */
export type HewanStation = HewanQr & { jamaah: JamaahQr[] }
export type HasilQr =
  | { tipe: 'hewan'; data: HewanStation }
  | { tipe: 'jamaah'; data: JamaahQr & { hewan: Pick<Hewan, 'id' | 'kode_resi' | 'jenis_hewan' | 'status'> | null } }

export interface StatusLog {
  id: string
  id_hewan: string
  id_user: string | null
  nama_user: string | null
  status_lama: StatusHewan | null
  status_baru: StatusHewan
  created_at: string
}

export interface PengantaranLog {
  id: string
  id_jamaah: string
  id_workspace: string
  id_user: string | null
  nama_user: string | null
  status_lama: StatusAntar | null
  status_baru: StatusAntar
  kurir: string | null
  keterangan: string | null
  created_at: string
}

// ============================================================
// Joined / Extended Types
// ============================================================

export interface HewanWithJamaah extends Hewan {
  jamaah: Jamaah[]
}

export interface HewanWithLog extends HewanWithJamaah {
  status_log: StatusLog[]
}

// Urutan proses hewan
export const STATUS_ORDER: StatusHewan[] = [
  'TERDAFTAR',
  'SAMPAI_MASJID',
  'MENUNGGU_SEMBELIH',
  'DIPANGGIL',
  'SEDANG_DISEMBELIH',
  'SUDAH_DISEMBELIH',
  'PENGULITAN',
  'PENCACAHAN',
  'PACKING',
  'SELESAI',
]

// ============================================================
// PDF / Print Config
// ============================================================

export interface LabelConfig {
  lebarMm: number
  tinggiMm: number
  ukuranKertas: 'A4' | 'F4'
  kolomPerBaris: number
}

export const DEFAULT_LABEL_CONFIG: LabelConfig = {
  lebarMm: 85.6,
  tinggiMm: 53.98,
  ukuranKertas: 'A4',
  kolomPerBaris: 2,
}

export interface PenyembelihanConfig {
  namaPerLembar: number
}

// ============================================================
// API Response Types
// ============================================================

export interface ApiResponse<T> {
  data: T | null
  error: string | null
}

export interface TrackingResult {
  hewan: Hewan
  jamaah: Jamaah[]
}

// ============================================================
// Form Types
// ============================================================

export interface JamaahFormData {
  nama_lengkap: string
  atas_nama?: string
  no_hp?: string
  alamat_lengkap?: string
  metode_ambil?: MetodeAmbil
  catatan_khusus?: string
}

export interface HewanFormData {
  jenis_hewan: JenisHewan
  jamaah: JamaahFormData[]
}
