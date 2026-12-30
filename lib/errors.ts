// Dipakai di server dan browser: jangan impor modul server-only di sini.

export const PESAN_LAYANAN_OFFLINE =
  'Layanan database sedang tidak tersedia. Silakan coba beberapa saat lagi.'

/** Digest tetap agar app/error.tsx bisa mengenali DB mati (pesan error server disembunyikan di production). */
export const DIGEST_LAYANAN_OFFLINE = 'LAYANAN_OFFLINE'

export const PESAN_INTERNET_PUTUS = 'Koneksi internet terputus. Periksa sinyal lalu coba lagi.'

export class LayananOfflineError extends Error {
  digest = DIGEST_LAYANAN_OFFLINE
  constructor(sebab?: string) {
    super(PESAN_LAYANAN_OFFLINE, { cause: sebab })
  }
}

/** Auth gagal karena jaringan/server (status kosong atau 5xx), bukan karena kredensial salah. */
export function isAuthOffline(error: { status?: number } | null | undefined): boolean {
  return !!error && (!error.status || error.status >= 500)
}

/** fetch() yang gagal: Chrome "Failed to fetch", Firefox "NetworkError…", Safari "Load failed". */
export const internetPutus = (e: unknown) => e instanceof TypeError && /fetch|network|load failed/i.test(e.message)

export function pesanError(e: unknown, cadangan: string): string {
  if (internetPutus(e)) return PESAN_INTERNET_PUTUS
  // Jawaban server bukan JSON (misalnya halaman galat 504): pesan parsernya tidak berguna bagi panitia
  if (e instanceof SyntaxError) return cadangan
  return e instanceof Error && e.message ? e.message : cadangan
}
