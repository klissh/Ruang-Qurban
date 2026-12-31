// ============================================================
// Utility Functions
// ============================================================

/** Awalan nomor hewan satu paket: SAPI-A, SAPI-E, KMB-C. Sama dengan generate_next_kode_resi() di migrasi 020. */
export const awalanKode = (jenis: 'SAPI' | 'KAMBING', huruf: string) => `${jenis === 'SAPI' ? 'SAPI' : 'KMB'}-${huruf}`

/**
 * Konversi link Google Drive share ke embed preview
 * Input:  https://drive.google.com/file/d/1aBcDeFg/view?usp=sharing
 * Output: https://drive.google.com/file/d/1aBcDeFg/preview
 */
export function convertGDriveToPreview(url: string): string | null {
  try {
    // Match file ID dari berbagai format URL Google Drive
    const patterns = [
      /\/file\/d\/([a-zA-Z0-9_-]+)/,
      /id=([a-zA-Z0-9_-]+)/,
    ]

    for (const pattern of patterns) {
      const match = url.match(pattern)
      if (match) {
        return `https://drive.google.com/file/d/${match[1]}/preview`
      }
    }

    return null
  } catch {
    return null
  }
}

/** ID berkas dari link Google Drive asli, atau null. Hanya ID ini yang boleh masuk ke <iframe>. */
export const idGoogleDrive = (url: string): string | null =>
  url.match(/^https:\/\/drive\.google\.com\/(?:file\/d\/|(?:open|uc)\?(?:[^#]*&)?id=)([\w-]{10,})/)?.[1] ?? null

/**
 * Format tanggal Indonesia
 */
export function formatTanggal(dateStr: string): string {
  return new Date(dateStr).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * Format tanggal pendek
 */
export function formatTanggalPendek(dateStr: string): string {
  return new Date(dateStr).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

/** Tahun Hijriah berjalan, misalnya "1448". */
export function tahunHijriah(tanggal = new Date()): string {
  return new Intl.DateTimeFormat('en-u-ca-islamic', { year: 'numeric' }).format(tanggal).replace(/\D/g, '')
}

/**
 * Hitung jumlah maks jamaah berdasarkan jenis hewan
 */
export function getMaxJamaah(jenis: 'SAPI' | 'KAMBING'): number {
  return jenis === 'SAPI' ? 7 : 1
}

/**
 * Validasi URL Google Drive
 */
export function isValidGDriveUrl(url: string): boolean {
  return url.includes('drive.google.com') && (
    url.includes('/file/d/') || url.includes('?id=')
  )
}

/**
 * Truncate string dengan ellipsis
 */
export function truncate(str: string, maxLength: number): string {
  if (str.length <= maxLength) return str
  return str.slice(0, maxLength - 3) + '...'
}

/**
 * Convert mm ke points untuk PDF (1mm = 2.8346 pt)
 */
export function mmToPt(mm: number): number {
  return mm * 2.8346
}

const HTML_ENTITY: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

/**
 * Wajib untuk semua data yang disisipkan ke HTML cetak (document.write)
 */
export function escapeHtml(teks: string): string {
  return teks.replace(/[&<>"']/g, (c) => HTML_ENTITY[c])
}
