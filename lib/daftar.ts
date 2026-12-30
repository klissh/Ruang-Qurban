import 'server-only'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { type Access, dataOrThrow, dbErrorResponse } from '@/lib/access'
import { createServiceClient } from '@/lib/supabase/server'
import type { InfoDaftar } from '@/types'

/** Private bucket: tidak ada policy untuk anon maupun authenticated, hanya service_role di server. */
export const BUCKET_BUKTI = 'bukti-transfer'

// Batas kolom INTEGER di database
export const rupiahSchema = z.number().int('Nominal harus rupiah utuh').min(0, 'Nominal tidak boleh negatif').max(2_000_000_000, 'Nominal terlalu besar')

/** Info pendaftaran masjid untuk publik; null bila slug tidak ada. Id hanya untuk dipakai di server. */
export async function bacaInfoDaftar(slug: string): Promise<{ info: InfoDaftar; workspaceId: string; periodeId: string | null } | null> {
  // Service role: pengunjung tidak punya sesi dan anon tidak punya akses tabel apa pun
  const supabase = createServiceClient()
  const ws = dataOrThrow(await supabase
    .from('workspaces')
    .select('id, nama, slug, pendaftaran_dibuka, harga_sapi_a, harga_sapi_b, harga_kambing, info_rekening, catatan_pendaftaran')
    .eq('slug', slug)
    .is('deleted_at', null)
    .maybeSingle())
  if (!ws) return null
  const periode = dataOrThrow(await supabase
    .from('periode_qurban').select('id').eq('id_workspace', ws.id).eq('status', 'aktif').maybeSingle())
  const { id, ...publik } = ws
  return { info: { ...publik, periode_aktif: !!periode }, workspaceId: id, periodeId: periode?.id ?? null }
}

/** Antrean berisi data pribadi dan pembayaran, jadi mode lihat saja tidak cukup. Di demo isinya data contoh. */
export const bolehLihatPendaftaran = ({ permissions, workspace }: Access) => permissions.data_hewan === 'full' || workspace.is_demo

/** Kolom antrean yang ditampilkan di dashboard. */
export const KOLOM_PENDAFTARAN =
  'id, kode_pendaftaran, jenis_pilihan, nama_lengkap, atas_nama, no_hp, alamat_lengkap, metode_ambil, catatan_khusus, nominal_transfer, bukti_bayar_path, status, alasan_tolak, diproses_nama, diproses_pada, created_at'

/** Jawaban saat tidak ada baris MENUNGGU yang terubah: milik masjid lain (404) atau sudah diproses (409). */
export async function gagalDiproses({ supabase, workspaceId }: Access, id: string) {
  const { data, error } = await supabase
    .from('pendaftaran_masuk').select('status, diproses_nama').eq('id', id).eq('id_workspace', workspaceId).maybeSingle()
  if (error) return dbErrorResponse(error, 'Gagal membaca pendaftaran')
  if (!data) return NextResponse.json({ error: 'Pendaftaran tidak ditemukan' }, { status: 404 })
  const pesan = data.status === 'MENUNGGU'
    ? 'Periode pendaftaran ini sudah diarsipkan'
    : `Pendaftaran ini sudah ${data.status === 'DISETUJUI' ? 'disetujui' : 'ditolak'} oleh ${data.diproses_nama ?? 'panitia lain'}`
  return NextResponse.json({ error: pesan }, { status: 409 })
}
