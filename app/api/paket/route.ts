import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'
import { KOLOM_PAKET, rupiahSchema } from '@/lib/daftar'
import { POLA_PAKET } from '@/lib/paket'
import type { PolaPaket } from '@/types'

const teks = (maks: number) => z.string().trim().max(maks, `Maksimal ${maks} karakter`).nullable().transform((t) => t || null)

// Jenis, cara hitung, dan slot diisi database dari polanya. Huruf dan pola tidak bisa diubah setelah paket dibuat.
const isiSchema = z.strictObject({
  nama: z.string().trim().min(1, 'Isi nama paket').max(60, 'Nama paket maksimal 60 karakter'),
  deskripsi: teks(120),
  harga: rupiahSchema,
  porsi: teks(200),
  aktif: z.boolean(),
})
const tambahSchema = isiSchema.extend({
  kode_huruf: z.string().regex(/^[A-Z]$/, 'Pilih satu huruf A sampai Z'),
  pola_paket: z.enum(Object.keys(POLA_PAKET) as PolaPaket[], 'Pilih jenis paket'),
})
const ubahSchema = isiSchema.partial().extend({ id: z.uuid() })
  .refine((b) => Object.keys(b).length > 1, 'Tidak ada yang diubah')

const tidakAda = () => NextResponse.json({ error: 'Paket tidak ditemukan' }, { status: 404 })

// POST: tambah paket kustom. Batas 12 paket dijaga database.
export async function POST(request: NextRequest) {
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, tambahSchema)
  if (invalid) return invalid

  const { data, error } = await access.supabase
    .from('paket_qurban').insert({ ...body, id_workspace: access.workspaceId }).select(KOLOM_PAKET).single()
  if (error?.code === '23505') return NextResponse.json({ error: `Huruf ${body.kode_huruf} sudah dipakai paket lain. Pilih huruf lain.` }, { status: 409 })
  if (error) return dbErrorResponse(error, 'Paket belum ditambahkan')
  return NextResponse.json({ paket: data }, { status: 201 })
}

// PATCH: ubah nama, keterangan, harga, jatah daging, atau saklar aktif
export async function PATCH(request: NextRequest) {
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, ubahSchema)
  if (invalid) return invalid
  const { id, ...isi } = body

  const { data, error } = await access.supabase
    .from('paket_qurban').update(isi).eq('id', id).eq('id_workspace', access.workspaceId).select(KOLOM_PAKET).maybeSingle()
  if (error) return dbErrorResponse(error, 'Paket belum disimpan')
  return data ? NextResponse.json({ paket: data }) : tidakAda()
}

// DELETE: hapus paket kustom yang belum dipakai. Paket bawaan dan paket terpakai ditolak database.
export async function DELETE(request: NextRequest) {
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response
  const id = request.nextUrl.searchParams.get('id')
  if (!z.uuid().safeParse(id).success) return tidakAda()

  const { data, error } = await access.supabase
    .from('paket_qurban').delete().eq('id', id!).eq('id_workspace', access.workspaceId).select('id')
  if (error) return dbErrorResponse(error, 'Paket tidak dihapus')
  return data.length ? NextResponse.json({ success: true }) : tidakAda()
}
