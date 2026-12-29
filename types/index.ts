// ============================================================
// PORTAL TRACKING QURBAN — Type Definitions
// ============================================================

export type Role = 'SUPER_ADMIN' | 'ADMIN_PENDAFTARAN' | 'PETUGAS_LAPANGAN'

export type JenisHewan = 'SAPI' | 'KAMBING'

export type StatusHewan =
  | 'TERDAFTAR'
  | 'SAMPAI_MASJID'
  | 'MENUNGGU_SEMBELIH'
  | 'SEDANG_DISEMBELIH'
  | 'SUDAH_DISEMBELIH'
  | 'PENCACAHAN'
  | 'PACKING'
  | 'SELESAI'

export type StatusAntar =
  | 'BELUM_DIANTAR'
  | 'SEDANG_DIANTAR'
  | 'SUDAH_DIANTAR'
  | 'GAGAL_DIANTAR'

export interface Kurir {
  id: string
  id_workspace: string
  nama: string
  no_hp: string | null
  created_at: string
  updated_at: string
}

export type StatusPeriode = 'aktif' | 'arsip'

// ============================================================
// Database Row Types
// ============================================================

export interface Periode {
  id: string
  id_workspace: string
  tahun: number
  nama_event: string | null
  tanggal_penyembelihan: string | null
  status: StatusPeriode
  diarsipkan_oleh: string | null
  diarsipkan_pada: string | null
  created_at: string
  updated_at: string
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
  id_workspace: string
  periode_id: string
  kode_resi: string        // SAPI-A01 (internal, untuk panitia)
  kode_publik: string      // X7KQ-2M9R (acak, untuk jamaah)
  jenis_hewan: JenisHewan
  status: StatusHewan
  url_dokumentasi: string | null
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export interface Jamaah {
  id: string
  id_workspace: string
  periode_id: string
  id_hewan: string | null
  nama_lengkap: string
  atas_nama: string | null   // nama keluarga jika mewakili
  no_hp: string | null
  alamat_lengkap: string | null
  kode_jamaah: string | null   // kode resi per-orang, auto-generate via trigger DB
  status_antar: StatusAntar
  waktu_antar: string | null
  diantar_oleh: string | null
  keterangan_gagal: string | null
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export interface StatusLog {
  id: string
  id_hewan: string
  id_user: string | null
  nama_user: string | null
  status_lama: StatusHewan | null
  status_baru: StatusHewan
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
  'SEDANG_DISEMBELIH',
  'SUDAH_DISEMBELIH',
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
}

export interface HewanFormData {
  jenis_hewan: JenisHewan
  jamaah: JamaahFormData[]
}
