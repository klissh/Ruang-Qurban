import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'
import { rapikanHp } from '@/lib/importParser'

const teks = (maks: number) => z.string().trim().max(maks).nullish().transform((v) => v || null)

const schema = z.object({
  id_hewan: z.uuid(),
  status_penerimaan: z.enum(['TERVERIFIKASI', 'PERLU_KONFIRMASI', 'SALAH_ALAMAT']),
  // Yang dilihat petugas saat membuka formulir; ditolak bila sudah diisi petugas lain
  penerimaan_sebelum: z.enum(['BELUM_TIBA', 'TERVERIFIKASI', 'PERLU_KONFIRMASI', 'SALAH_ALAMAT']),
  sumber_hewan: z.enum(['PEDAGANG', 'BAWA_SENDIRI']).nullish().transform((v) => v ?? null),
  nama_pengirim: teks(255),
  no_hp_pengirim: z.string().trim().max(50).nullish().transform((v, ctx) => {
    const { hp, masalah } = rapikanHp(v ?? '')
    if (masalah) ctx.addIssue({ code: 'custom', message: masalah })
    return hp || null
  }),
  ciri_fisik: teks(1000),
  nametag_terpasang: z.boolean(),
})

// PATCH: check-in hewan yang tiba di masjid, oleh petugas data hewan atau petugas status
export async function PATCH(request: NextRequest) {
  const { access, response } = await requireApiAccess('anggota')
  if (response) return response
  const { supabase, permissions, workspaceId } = access
  if (permissions.data_hewan !== 'full' && permissions.status !== 'full')
    return NextResponse.json({ error: 'Anda tidak punya akses untuk tindakan ini' }, { status: 403 })
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid
  const { id_hewan, penerimaan_sebelum, ...isian } = body

  const { data: hewan, error: hewanError } = await supabase
    .from('hewan')
    .select('id, kode_resi, status, status_penerimaan, waktu_tiba, diterima_oleh')
    .eq('id', id_hewan)
    .eq('id_workspace', workspaceId)
    .is('deleted_at', null)
    .maybeSingle()
  if (hewanError) return dbErrorResponse(hewanError, 'Gagal membaca data hewan')
  if (!hewan) return NextResponse.json({ error: 'Hewan tidak ditemukan' }, { status: 404 })

  const konflik = (error: string) => NextResponse.json({ error }, { status: 409 })
  if (hewan.status !== 'TERDAFTAR' && hewan.status !== 'SAMPAI_MASJID')
    return konflik(`${hewan.kode_resi} sudah masuk tahap berikutnya, data penerimaannya tidak bisa diubah`)
  if (hewan.status_penerimaan !== penerimaan_sebelum)
    return konflik(`${hewan.kode_resi} baru saja diperiksa petugas lain. Data dimuat ulang.`)

  const cocok = isian.status_penerimaan === 'TERVERIFIKASI'
  const naik = cocok && hewan.status === 'TERDAFTAR'
  const { data: updated, error } = await supabase
    .from('hewan')
    .update({
      ...isian,
      ...(naik && { status: 'SAMPAI_MASJID' }),
      // Jam tiba dan penerima pertama tetap tercatat walau isiannya diperbaiki belakangan
      ...(cocok && (naik || !hewan.waktu_tiba) && { waktu_tiba: new Date().toISOString(), diterima_oleh: access.namaUser }),
    })
    .eq('id', id_hewan)
    .eq('status', hewan.status)
    .eq('status_penerimaan', penerimaan_sebelum)
    .select('id, status, sumber_hewan, status_penerimaan, nama_pengirim, no_hp_pengirim, ciri_fisik, nametag_terpasang, waktu_tiba, diterima_oleh')
  if (error) return dbErrorResponse(error, 'Gagal menyimpan penerimaan hewan')
  if (!updated.length)
    return konflik(`${hewan.kode_resi} tidak bisa diubah: periode sudah diarsipkan atau baru saja diperiksa petugas lain`)

  if (naik) {
    const { error: logError } = await supabase.from('status_log').insert({
      id_hewan, id_user: access.userId, nama_user: access.namaUser, status_lama: 'TERDAFTAR', status_baru: 'SAMPAI_MASJID',
    })
    if (logError) console.error('[status_log]', logError.code, logError.message)
  }
  return NextResponse.json({ hewan: updated[0] })
}
