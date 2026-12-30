import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, parseBody, requireApiAccess } from '@/lib/access'

const schema = z.object({ id_jamaah: z.uuid(), sudah_dipacking: z.boolean() })

// PATCH: tandai kantong satu jamaah sudah terlabel. Tidak mengubah status hewan, jadi tidak ada WhatsApp.
export async function PATCH(request: NextRequest) {
  const { access, response } = await requireApiAccess('status')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid
  const { supabase, workspaceId } = access
  const { id_jamaah, sudah_dipacking } = body

  const { data, error: bacaError } = await supabase
    .from('jamaah')
    .select('id, sudah_dipacking, waktu_packing, dipacking_oleh, hewan!inner(kode_resi, status)')
    .eq('id', id_jamaah)
    .eq('id_workspace', workspaceId)
    .is('deleted_at', null)
    .maybeSingle()
  if (bacaError) return dbErrorResponse(bacaError, 'Gagal membaca data jamaah')
  if (!data) return NextResponse.json({ error: 'Jamaah tidak ditemukan' }, { status: 404 })

  const { hewan: h, ...jamaah } = data
  const hewan = h as unknown as { kode_resi: string; status: string }
  if (hewan.status !== 'PACKING')
    return NextResponse.json({ error: `Kantong tidak bisa ditandai: ${hewan.kode_resi} tidak sedang di tahap Packing` }, { status: 409 })
  // Dipindai dua kali: petugas dan jam yang pertama tetap tercatat
  if (jamaah.sudah_dipacking === sudah_dipacking) return NextResponse.json({ jamaah, sebelumnya: true })

  const { data: updated, error } = await supabase
    .from('jamaah')
    .update({
      sudah_dipacking,
      waktu_packing: sudah_dipacking ? new Date().toISOString() : null,
      dipacking_oleh: sudah_dipacking ? access.namaUser : null,
    })
    .eq('id', id_jamaah)
    .eq('sudah_dipacking', jamaah.sudah_dipacking)
    .select('id, sudah_dipacking, waktu_packing, dipacking_oleh')
  if (error) return dbErrorResponse(error, 'Gagal menandai kantong')
  if (!updated.length)
    return NextResponse.json({ error: 'Kantong tidak bisa ditandai: periode sudah diarsipkan atau baru saja diubah petugas lain' }, { status: 409 })
  return NextResponse.json({ jamaah: updated[0], sebelumnya: false })
}
