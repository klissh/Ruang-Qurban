import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'
import { ALASAN_GAGAL } from '@/lib/lapangan'
import { STATUS_ANTAR_CONFIG } from '@/lib/statusLabels'
import type { StatusAntar } from '@/types'

const STATUS_ANTAR = ['BELUM_DIANTAR', 'SEDANG_DIANTAR', 'SUDAH_DIANTAR', 'GAGAL_DIANTAR'] as const

const schema = z.object({
  ids: z.array(z.uuid()).min(1, 'ids wajib diisi').max(500),
  status_antar: z.enum(STATUS_ANTAR),
  // Status (dan kurir) yang dilihat petugas saat menyimpan; baris yang sudah berubah tidak ditimpa
  expected_status: z.enum(STATUS_ANTAR, 'wajib diisi, muat ulang halaman ini'),
  expected_kurir: z.string().max(255).nullish(),
  diantar_oleh: z.string().trim().max(255).nullish(),
  keterangan_gagal: z.enum(ALASAN_GAGAL, 'Pilih alasan gagal dari daftar').nullish(),
  /** Alasan koreksi, wajib saat Super Admin mengubah jamaah yang sudah menerima */
  keterangan: z.string().trim().max(500).nullish(),
})

const konflik = (error: string) => NextResponse.json({ error }, { status: 409 })

export async function PATCH(request: NextRequest) {
  const { access, response } = await requireApiAccess('pengantaran')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid
  const { supabase, workspaceId } = access
  const { status_antar, expected_status, expected_kurir, diantar_oleh, keterangan_gagal, keterangan } = body
  const ids = [...new Set(body.ids)]

  const baca = () => supabase
    .from('jamaah')
    .select('id, nama_lengkap, status_antar, diantar_oleh, hewan!inner(kode_resi, status)')
    .in('id', ids)
    .eq('id_workspace', workspaceId)
    .is('deleted_at', null)

  const { data: sekarang, error: bacaError } = await baca()
  if (bacaError) return dbErrorResponse(bacaError, 'Gagal membaca data pengantaran')
  const belumSiap = sekarang
    .map((j) => j.hewan as unknown as { kode_resi: string; status: string })
    .find((h) => h.status !== 'SELESAI')
  if (belumSiap) return konflik(`Daging ${belumSiap.kode_resi} belum bisa diantar: hewannya belum berstatus Siap Distribusi`)

  if (expected_status === 'SUDAH_DIANTAR') {
    if (!access.isSuperAdmin) return konflik('Jamaah ini sudah menerima daging. Koreksi hanya oleh Super Admin.')
    if (!keterangan) return NextResponse.json({ error: 'Keterangan koreksi wajib diisi' }, { status: 400 })
  }

  const updateData: Record<string, string | null> = {
    status_antar,
    // waktu_antar: kosong jika BELUM_DIANTAR, isi timestamp untuk semua status lain
    waktu_antar: status_antar === 'BELUM_DIANTAR' ? null : new Date().toISOString(),
    // keterangan_gagal: isi jika GAGAL_DIANTAR, kosongkan untuk status lain
    keterangan_gagal: (status_antar === 'GAGAL_DIANTAR' && keterangan_gagal) || null,
  }
  if (diantar_oleh !== undefined) updateData.diantar_oleh = diantar_oleh || null

  // Syarat status ada di UPDATE itu sendiri: dari dua klaim bersamaan hanya satu yang mengenai barisnya
  let ubah = supabase
    .from('jamaah')
    .update(updateData)
    .in('id', ids)
    .eq('id_workspace', workspaceId)
    .eq('status_antar', expected_status)
    .is('deleted_at', null)
  if (expected_kurir !== undefined)
    ubah = expected_kurir ? ubah.eq('diantar_oleh', expected_kurir) : ubah.is('diantar_oleh', null)
  const { data: updated, error } = await ubah
    .select('id, kode_jamaah, status_antar, waktu_antar, diantar_oleh, keterangan_gagal')
  if (error) return dbErrorResponse(error, 'Gagal memperbarui status pengantaran')

  let pesanKonflik: string | null = null
  if (updated.length < ids.length) {
    const berhasil = new Set(updated.map((j) => j.id))
    const { data: terbaru, error: ulangError } = await baca()
    if (ulangError) console.error('[pengantaran]', ulangError.code, ulangError.message)
    const lain = (terbaru ?? []).filter((j) => !berhasil.has(j.id)
      && (j.status_antar !== expected_status || (expected_kurir !== undefined && (j.diantar_oleh ?? '') !== (expected_kurir ?? ''))))
    pesanKonflik = lain.length
      ? lain.slice(0, 3).map((j) => `${j.nama_lengkap} sudah ditangani oleh ${j.diantar_oleh ?? 'petugas lain'} dengan status ${STATUS_ANTAR_CONFIG[j.status_antar as StatusAntar].label}`).join('. ')
        + (lain.length > 3 ? `. Dan ${lain.length - 3} jamaah lain.` : '.')
      : 'Tidak bisa diubah: jamaah sudah dihapus atau periodenya sudah diarsipkan.'
  }
  if (!updated.length) return konflik(pesanKonflik!)

  const { error: logError } = await supabase.from('pengantaran_log').insert(updated.map((j) => ({
    id_jamaah: j.id,
    id_workspace: workspaceId,
    status_lama: expected_status,
    status_baru: status_antar,
    kurir: j.diantar_oleh,
    keterangan: keterangan || j.keterangan_gagal,
  })))
  if (logError) console.error('[pengantaran_log]', logError.code, logError.message)

  return NextResponse.json({ success: true, updated, konflik: pesanKonflik })
}

// GET: riwayat pengantaran satu jamaah, terbaru dulu
export async function GET(request: NextRequest) {
  const { access, response } = await requireApiAccess('anggota')
  if (response) return response
  if (access.permissions.pengantaran === 'none')
    return NextResponse.json({ error: 'Anda tidak punya akses untuk tindakan ini' }, { status: 403 })
  const id = z.uuid().safeParse(request.nextUrl.searchParams.get('id_jamaah'))
  if (!id.success) return NextResponse.json({ error: 'id_jamaah wajib diisi' }, { status: 400 })

  const { data, error } = await access.supabase
    .from('pengantaran_log')
    .select('id, nama_user, status_lama, status_baru, kurir, keterangan, created_at')
    .eq('id_jamaah', id.data)
    .eq('id_workspace', access.workspaceId)
    .order('created_at', { ascending: false })
    .limit(20)
  if (error) return dbErrorResponse(error, 'Gagal membaca riwayat pengantaran')
  return NextResponse.json({ data })
}
