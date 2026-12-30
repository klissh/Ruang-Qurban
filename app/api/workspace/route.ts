import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'
import { KOLOM_PENGATURAN, rupiahSchema } from '@/lib/daftar'
import { rapikanHp } from '@/lib/importParser'

const teks = (maks: number) => z.string().trim().max(maks, `Maksimal ${maks.toLocaleString('id-ID')} karakter`).transform((t) => t || null)
const kontak = z.object({
  nama: z.string().trim().min(1, 'Isi nama kontak panitia').max(100),
  no_hp: z.string().transform((t, ctx) => {
    const { hp, masalah } = rapikanHp(t)
    if (hp && !masalah) return hp
    ctx.addIssue({ code: 'custom', message: 'Nomor WhatsApp kontak panitia tidak valid, contoh: 081234567890' })
    return z.NEVER
  }),
  peran: z.string().trim().max(50).optional().transform((t) => t || undefined),
})

const schema = z.object({
  nama: z.string().trim().min(3, 'Minimal 3 huruf').max(255),
  pendaftaran_dibuka: z.boolean(),
  sapi_a_aktif: z.boolean(),
  sapi_b_aktif: z.boolean(),
  kambing_aktif: z.boolean(),
  kambing_is_penitipan: z.boolean(),
  harga_sapi_a: rupiahSchema.nullable(),
  harga_sapi_b: rupiahSchema.nullable(),
  harga_kambing: rupiahSchema.nullable(),
  nama_bank: teks(100),
  kode_bank: teks(20),
  no_rekening: teks(50).refine((t) => !t || /^\d[\d .-]*$/.test(t), 'Nomor rekening hanya berisi angka'),
  atas_nama_rekening: teks(150),
  info_rekening: teks(1000),
  info_pelaksanaan: teks(2000),
  info_porsi: teks(2000),
  catatan_pendaftaran: teks(2000),
  cp_panitia: z.array(kontak).max(3, 'Maksimal 3 kontak panitia'),
}).partial().refine((b) => Object.keys(b).length > 0, 'Tidak ada yang diubah')

// PATCH: ganti nama masjid atau pengaturan pendaftaran online; hanya kolom yang dikirim. Slug tetap, jadi alamat dashboard tidak berubah.
export async function PATCH(request: NextRequest) {
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid

  const { data, error } = await access.supabase
    .from('workspaces')
    .update(body)
    .eq('id', access.workspaceId)
    .select(`nama, ${KOLOM_PENGATURAN}`)
  if (error) return dbErrorResponse(error, 'Gagal menyimpan pengaturan masjid')
  if (!data.length) return NextResponse.json({ error: 'Anda tidak punya akses untuk tindakan ini' }, { status: 403 })
  return NextResponse.json({ success: true, ...data[0] })
}
