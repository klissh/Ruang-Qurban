import { createHmac, randomBytes } from 'node:crypto'
import type { createServiceClient } from '@/lib/supabase/server'

// Hanya untuk server. Pemeriksa bentuk kode yang juga dipakai browser ada di lib/kodeLacak.ts.
// Padanannya di database: generate_secure_tracking_code() (migrasi 017). Diuji: node --test lib/tracking-code.test.mjs

/** Tanpa I L O U 0 1 yang mudah salah baca. 30 pilihan, 12 huruf: sekitar 59 bit. */
export const HURUF_KODE = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'
const BATAS_BITA = 256 - (256 % HURUF_KODE.length)

export function buatKodeLacak(): string {
  let kode = ''
  while (kode.length < 12) {
    // Bita di atas kelipatan 30 dibuang, supaya semua huruf berpeluang sama
    for (const b of randomBytes(12)) if (b < BATAS_BITA && kode.length < 12) kode += HURUF_KODE[b % HURUF_KODE.length]
  }
  return kode.replace(/(.{4})(?=.)/g, '$1-')
}

/** Kode yang belum dipakai pendaftaran maupun hewan mana pun. null = database bermasalah. */
export async function kodeLacakUnik(supabase: ReturnType<typeof createServiceClient>): Promise<string | null> {
  for (;;) {
    const kode = buatKodeLacak()
    const hasil = await Promise.all([
      supabase.from('pendaftaran_masuk').select('id').eq('kode_pendaftaran', kode).maybeSingle(),
      supabase.from('hewan').select('id').eq('kode_publik', kode).maybeSingle(),
    ])
    if (hasil.some((h) => h.error)) return null
    if (hasil.every((h) => !h.data)) return kode
  }
}

/** Alamat IP tidak pernah disimpan. Garamnya kunci server, jadi hash tidak bisa dicocokkan dari daftar IP. */
export const hashIp = (ip: string) => createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY!).update(`tracking:${ip}`).digest('hex')
