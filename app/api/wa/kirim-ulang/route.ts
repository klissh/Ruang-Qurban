import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, layananOffline, parseBody, requireApiAccess } from '@/lib/access'
import { LayananOfflineError } from '@/lib/errors'
import { kabariDisetujui, kabariStatus } from '@/lib/notifikasi'

const pendaftaranSchema = z.object({ jenis: z.literal('PENDAFTARAN'), id: z.uuid() })
const statusSchema = z.object({
  jenis: z.literal('STATUS'), id: z.uuid(), status: z.enum(['SEDANG_DISEMBELIH', 'SELESAI']),
  id_jamaah: z.array(z.uuid()).min(1).max(7).optional(), // kosong = semua jamaah hewan ini
})
const schema = z.discriminatedUnion('jenis', [pendaftaranSchema, statusSchema])

// POST: kirim ulang pesan yang gagal. Nomor dan isi pesan selalu dibaca dari database, jadi endpoint ini tidak bisa dipakai mengirim pesan bebas.
export async function POST(request: NextRequest) {
  const mentah = schema.safeParse(await request.clone().json().catch(() => null))
  const { access, response } = await requireApiAccess(mentah.data?.jenis === 'STATUS' ? 'status' : 'data_hewan')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid
  if (access.workspace.is_demo) return NextResponse.json({ error: 'Mode demo tidak mengirim WhatsApp' }, { status: 403 })

  try {
    if (body.jenis === 'PENDAFTARAN') {
      const wa = await kabariDisetujui(access, body.id, request.nextUrl.origin)
      return wa ? NextResponse.json({ wa }) : NextResponse.json({ error: 'Pendaftaran ini belum disetujui atau datanya sudah dihapus' }, { status: 404 })
    }
    const { data: hewan, error } = await access.supabase.from('hewan').select('id, kode_resi, kode_publik, status, url_dokumentasi')
      .eq('id', body.id).eq('id_workspace', access.workspaceId).is('deleted_at', null).maybeSingle()
    if (error) return dbErrorResponse(error, 'Gagal membaca data hewan')
    if (!hewan) return NextResponse.json({ error: 'Hewan tidak ditemukan' }, { status: 404 })
    // Pesan lama tidak dikirim lagi bila hewannya sudah berpindah tahap
    if (hewan.status !== body.status) return NextResponse.json({ error: `${hewan.kode_resi} sudah berpindah tahap, jadi pesan lamanya tidak dikirim lagi` }, { status: 409 })
    return NextResponse.json({ wa: await kabariStatus(access, hewan, body.status, request.nextUrl.origin, body.id_jamaah) })
  } catch (e) {
    if (e instanceof LayananOfflineError) return layananOffline()
    throw e
  }
}
