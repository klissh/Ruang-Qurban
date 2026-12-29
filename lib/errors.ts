// Dipakai di server dan browser: jangan impor modul server-only di sini.

export const PESAN_LAYANAN_OFFLINE =
  'Layanan database sedang tidak tersedia. Silakan coba beberapa saat lagi.'

/** Digest tetap agar app/error.tsx bisa mengenali DB mati (pesan error server disembunyikan di production). */
export const DIGEST_LAYANAN_OFFLINE = 'LAYANAN_OFFLINE'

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

export function pesanError(e: unknown, cadangan: string): string {
  return e instanceof Error && e.message ? e.message : cadangan
}
