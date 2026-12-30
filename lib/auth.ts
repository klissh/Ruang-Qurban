import { PESAN_INTERNET_PUTUS, PESAN_LAYANAN_OFFLINE } from '@/lib/errors'

interface GalatAuth { status?: number; code?: string; message?: string }

const PESAN_TERLALU_SERING = 'Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.'

/** Gangguan yang bukan kesalahan isian: sinyal, server, atau terlalu sering. Null bila bukan ketiganya. */
export function pesanGangguan(error: GalatAuth): string | null {
  if (!error.status) return PESAN_INTERNET_PUTUS
  if (error.status >= 500) return PESAN_LAYANAN_OFFLINE
  if (error.status === 429) return PESAN_TERLALU_SERING
  return null
}

const PESAN_KODE: Record<string, string> = {
  user_already_exists: 'Email ini sudah terdaftar. Silakan masuk atau gunakan email lain.',
  email_exists: 'Email ini sudah terdaftar. Silakan masuk atau gunakan email lain.',
  signup_disabled: 'Pendaftaran akun baru sedang dinonaktifkan.',
  email_address_invalid: 'Alamat email tidak valid. Periksa ejaannya.',
  validation_failed: 'Alamat email tidak valid. Periksa ejaannya.',
  email_address_not_authorized: 'Email ini belum bisa menerima pesan dari kami. Gunakan email lain.',
  weak_password: 'Password terlalu lemah. Gunakan minimal 6 karakter dan jangan yang mudah ditebak.',
  same_password: 'Password baru harus berbeda dari password lama.',
}

/** Pesan untuk panitia, tanpa pernah menampilkan teks mentah dari server. */
export function pesanAuth(error: GalatAuth, cadangan: string): string {
  return pesanGangguan(error) ?? PESAN_KODE[error.code ?? ''] ?? cadangan
}

export function pesanDaftar(error: GalatAuth): string {
  // GoTrue menjawab 500 bila email konfirmasi gagal dikirim, termasuk ke alamat yang sudah pernah terdaftar
  if (error.status === 500)
    return 'Email konfirmasi gagal dikirim. Bila email ini sudah pernah didaftarkan, coba masuk. Bila belum, coba lagi beberapa menit kemudian.'
  return pesanAuth(error, 'Akun gagal dibuat. Periksa isian lalu coba lagi.')
}

// Email untuk halaman /verify-email. Disimpan di tab ini saja, bukan di URL, supaya tidak tercatat di riwayat dan log.
const KUNCI = 'rq-verifikasi'
export interface Verifikasi { email: string; dikirimPada: number }

export function simpanVerifikasi(v: Verifikasi) {
  try { sessionStorage.setItem(KUNCI, JSON.stringify(v)) } catch {}
}

export function bacaVerifikasi(): Verifikasi {
  try {
    const v = JSON.parse(sessionStorage.getItem(KUNCI) ?? '')
    if (typeof v.email === 'string' && typeof v.dikirimPada === 'number') return v
  } catch {}
  return { email: '', dikirimPada: 0 }
}
