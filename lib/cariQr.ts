import type { HasilQr } from '@/types'

/** Token QR, kode hewan (SAPI-A01), atau kode jamaah (SAPI-A01-3) menjadi datanya yang terbaru. */
export async function cariQr(kode: string): Promise<HasilQr> {
  const res = await fetch(`/api/qr/resolve?token=${encodeURIComponent(kode)}`)
  const hasil = await res.json()
  if (!res.ok) throw new Error(hasil.error)
  return hasil
}

export async function tandaiKantong(id_jamaah: string, sudah_dipacking: boolean) {
  const res = await fetch('/api/jamaah/packing', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id_jamaah, sudah_dipacking }),
  })
  const hasil = await res.json()
  if (!res.ok) throw new Error(hasil.error)
  return hasil as { jamaah: { sudah_dipacking: boolean; waktu_packing: string | null; dipacking_oleh: string | null }; sebelumnya: boolean }
}
