import type { SupabaseClient, User } from '@supabase/supabase-js'
import { isAuthOffline } from '@/lib/errors'

/**
 * fetch untuk klien Supabase di server: berhenti setelah 10 detik, dan gangguan jaringan
 * diubah menjadi 504. Tanpa ini postgrest-js mengulang GET tiga kali (7 detik lebih)
 * sebelum pengguna diberi tahu bahwa database mati.
 */
export const fetchBerbatas: typeof fetch = async (input, init) => {
  try {
    return await fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(10_000) })
  } catch (e) {
    return Response.json({ message: e instanceof Error ? e.message : 'fetch failed' }, { status: 504 })
  }
}

/**
 * getUser dengan batas 10 detik: saat token kedaluwarsa dan server mati, auth-js terus
 * mencoba memperbarui token selama sekitar 25 detik, melewati batas waktu proxy Vercel.
 */
export async function getUserBerbatas(supabase: SupabaseClient): Promise<{ user: User | null; offline: boolean }> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const habis = new Promise<null>((resolve) => { timer = setTimeout(resolve, 10_000, null) })
  const hasil = await Promise.race([supabase.auth.getUser(), habis])
  clearTimeout(timer)
  return hasil ? { user: hasil.data.user, offline: isAuthOffline(hasil.error) } : { user: null, offline: true }
}
