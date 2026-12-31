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
  kode_publik: string      // K7QM-2XRT-9BHN (acak, untuk jamaah)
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
  catatan_khusus: string | null   // catatan internal panitia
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

/** Satu chip di katalog permintaan milik masjid */
export interface ItemPermintaan {
  kode: string
  label: string
  aktif: boolean
  punya_kuota: boolean             // false = aktivitas & pengolahan, mis. "Tanpa Tulang"
  kuota_per_hewan: number | null
  berlaku_untuk: 'SEMUA' | JenisHewan
}

/** Batas = bagian berkuota per orang; null = bebas, 0 = tidak menerima. */
export interface AturanPermintaan {
  permintaan_aktif: boolean
  maks_permintaan_sapi: number | null
  maks_permintaan_kambing: number | null
  katalog_permintaan: ItemPermintaan[]
}

/** Baris permintaan_bagian yang masih berlaku; status dan sumbernya dihitung database */
export interface Permintaan {
  id: string
  id_hewan: string
  id_jamaah: string
  kode_item: string
  label_item: string
  status: 'TERKONFIRMASI' | 'CADANGAN' | 'TERPENUHI_SURPLUS'
  id_hewan_sumber: string | null
  urutan_antrean: number
}

export interface PermintaanTampil extends Pick<Permintaan, 'id' | 'kode_item' | 'label_item' | 'status'> {
  nomor: number | null             // nomor antrean cadangan
  sumber: string | null            // kode sapi lain asal bagiannya
}

/** Pengaturan pendaftaran online milik masjid. Harga null = belum diatur. */
export interface PengaturanDaftar extends AturanPermintaan {
  pendaftaran_dibuka: boolean
  sapi_a_aktif: boolean
  sapi_b_aktif: boolean
  kambing_aktif: boolean
  kambing_is_penitipan: boolean    // false = kambing disediakan masjid
  harga_sapi_a: number | null      // per orang (1/7 sapi)
  harga_sapi_b: number | null      // flat per ekor, berapa pun jumlah namanya
  harga_kambing: number | null     // per ekor
  nama_bank: string | null
  kode_bank: string | null
  no_rekening: string | null
  atas_nama_rekening: string | null
  info_rekening: string | null     // teks bebas lama, dipakai bila rekening terstruktur kosong
  info_pelaksanaan: string | null
  info_porsi: string | null
  porsi_sapi: string | null        // hak daging per 1/7 sapi, tampil di kartu paket
  porsi_kambing: string | null     // hak daging per ekor
  catatan_pendaftaran: string | null
  cp_panitia: KontakPanitia[]      // maks. 3
}

export interface KontakPanitia { nama: string; no_hp: string; peran?: string }

/** Jawaban GET /api/daftar/[slug]: satu-satunya data masjid yang boleh dilihat publik */
export interface InfoDaftar extends PengaturanDaftar {
  nama: string
  slug: string
  periode_aktif: { nama_event: string; tahun: number } | null
}

/** Satu hewan di halaman tracking publik. Tidak memuat no. HP, alamat, pembayaran, dan id internal. */
export interface HewanLacak extends Pick<Hewan, 'kode_resi' | 'status'> {
  url_dokumentasi: string | null
  jamaah: (Pick<Jamaah, 'nama_lengkap' | 'atas_nama' | 'kode_jamaah'> & {
    status_antar: StatusAntar; diantar_oleh: string | null; keterangan_gagal: string | null
  })[]
}

/** Jawaban tracking kode pendaftaran yang belum punya hewan. DISETUJUI hanya bila hewannya kemudian dihapus panitia. */
export type StatusDaftar = { mode: 'PENDAFTARAN'; nama_masjid: string; cp_panitia: KontakPanitia[] } & (
  | { status: 'MENUNGGU'; kode_pendaftaran: string; jenis_pilihan: JenisPilihan; jumlah_slot: number; daftar_nama: string[]; porsi_info: string | null }
  | { status: 'DITOLAK' } // alasannya hanya untuk panitia, bisa memuat nominal atau rekening
  | { status: 'DISETUJUI' })

export interface PendaftaranMasuk {
  id: string
  kode_pendaftaran: string
  jenis_pilihan: JenisPilihan
  nama_lengkap: string
  atas_nama: string | null         // ringkasan: "nama1 (+3 lainnya)"
  daftar_pengqurban: { atas_nama: string; permintaan_kode?: string[] }[]
  jumlah_slot: number
  no_hp: string
  alamat_lengkap: string | null
  metode_ambil: MetodeAmbil
  catatan_khusus: string | null
  sumber_hewan: SumberHewan | null
  nama_pengirim: string | null
  no_hp_pengirim: string | null
  sudah_transfer: boolean
  nominal_transfer: number
  harga_satuan_snapshot: number | null  // harga saat mendaftar; null = saat itu belum diatur
  total_tagihan_snapshot: number | null
  bukti_bayar_path: string | null
  status: StatusPendaftaran
  alasan_tolak: string | null
  diproses_nama: string | null
  diproses_pada: string | null
  created_at: string
}

/** Hasil kirim WhatsApp yang sebenarnya. `dilewati` = tanpa nomor yang valid, atau pengiriman tidak aktif. */
export interface HasilWa {
  terkirim: number
  gagal: number
  dilewati: number
  daftar_gagal: { id: string; nama: string }[]
  /** Server tidak punya token, atau mode demo */
  tidak_aktif?: boolean
}
/** Pesan yang bisa dikirim ulang. Isi pesannya disusun lagi oleh server, bukan dikirim dari browser. */
export type KirimUlangWa =
  | { jenis: 'PENDAFTARAN'; id: string }
  | { jenis: 'STATUS'; id: string; status: 'SEDANG_DISEMBELIH' | 'SELESAI'; id_jamaah?: string[] }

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
  permintaan?: PermintaanTampil[]
}

/** Jawaban /api/qr/resolve. `titipan`: bagian hewan ini yang dijanjikan ke jamaah sapi lain. */
export type HewanStation = HewanQr & { jamaah: JamaahQr[]; titipan?: { id: string; label_item: string; nama: string; kode_resi: string }[] }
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
  permintaan_kode?: string[]
}

export interface HewanFormData {
  jenis_hewan: JenisHewan
  jamaah: JamaahFormData[]
}
