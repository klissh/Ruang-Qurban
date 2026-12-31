import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, layananOffline, parseBody, requireApiAccess } from '@/lib/access'
import { amankanWa, kabariStatus } from '@/lib/notifikasi'
import { createServiceClient } from '@/lib/supabase/server'
import { statusMundur } from '@/lib/lapangan'
import { STATUS_ORDER } from '@/types'

const statusSchema = z.object({
  id_hewan: z.uuid(),
  status_baru: z.enum(STATUS_ORDER),
  // Status yang dilihat petugas saat menekan tombol 1-sentuhan; ditolak bila sudah diubah petugas lain
  status_sebelum: z.enum(STATUS_ORDER).optional(),
  // null = hapus, undefined = jangan sentuh. Ditampilkan sebagai iframe di tracking publik,
  // jadi hanya Google Drive yang diterima.
  url_dokumentasi: z.string()
    .startsWith('https://drive.google.com/', 'Harus link Google Drive').max(500)
    .or(z.literal('')).nullish(),
})

const tukarSchema = z.object({ id_hewan_a: z.uuid(), id_hewan_b: z.uuid() })

// PATCH: ubah status / link dokumentasi
export async function PATCH(request: NextRequest) {
  const { access, response } = await requireApiAccess('status')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, statusSchema)
  if (invalid) return invalid
  const { supabase, workspaceId } = access
  const { id_hewan, status_baru, status_sebelum, url_dokumentasi } = body

  // Ambil data hewan sekarang (untuk status_lama dan validasi workspace)
  const { data: hewan, error: hewanError } = await supabase
    .from('hewan')
    .select('id, kode_resi, kode_publik, status, url_dokumentasi')
    .eq('id', id_hewan)
    .eq('id_workspace', workspaceId)
    .is('deleted_at', null)
    .maybeSingle()

  if (hewanError) return dbErrorResponse(hewanError, 'Gagal membaca data hewan')
  if (!hewan) return NextResponse.json({ error: 'Hewan tidak ditemukan' }, { status: 404 })

  if (status_sebelum && status_sebelum !== hewan.status)
    return NextResponse.json({ error: `Status ${hewan.kode_resi} sudah diubah petugas lain. Data dimuat ulang.` }, { status: 409 })

  // Memundurkan hewan yang dagingnya sudah keluar akan menghapus bukti penerimaan jamaah
  const mundurDariSelesai = hewan.status === 'SELESAI' && status_baru !== 'SELESAI'
  if (mundurDariSelesai) {
    const { data: keluar, error: antarError } = await supabase
      .from('jamaah')
      .select('status_antar')
      .eq('id_hewan', id_hewan)
      .in('status_antar', ['SUDAH_DIANTAR', 'SEDANG_DIANTAR'])
      .is('deleted_at', null)
    if (antarError) return dbErrorResponse(antarError, 'Gagal memeriksa data pengantaran')
    if (keluar.length) {
      const sudah = keluar.filter((j) => j.status_antar === 'SUDAH_DIANTAR').length
      const alasan = sudah ? `${sudah} jamaah sudah menerima daging` : `${keluar.length} jamaah sedang diantar dagingnya`
      return NextResponse.json({ error: `Tidak dapat memundurkan status ${hewan.kode_resi} karena ${alasan}` }, { status: 409 })
    }
  }

  const updateData: Record<string, string | null> = { status: status_baru }
  if (url_dokumentasi !== undefined) updateData.url_dokumentasi = url_dokumentasi || null
  if (status_baru !== hewan.status) {
    if (status_baru === 'DIPANGGIL') updateData.dipanggil_pada = new Date().toISOString()
    else if (statusMundur('DIPANGGIL', status_baru)) updateData.dipanggil_pada = null
  }

  const { data: updated, error: updateError } = await supabase
    .from('hewan')
    .update(updateData)
    .eq('id', id_hewan)
    .eq('status', hewan.status)
    .select('id')

  if (updateError) return dbErrorResponse(updateError, 'Gagal mengubah status')
  // 0 baris: RLS menolak karena periode diarsipkan, atau status berubah tepat setelah dibaca di atas
  if (!updated.length)
    return NextResponse.json({ error: 'Status tidak bisa diubah: periode sudah diarsipkan atau baru saja diubah petugas lain' }, { status: 409 })

  // Hanya link dokumentasi yang disimpan: tidak ada perubahan status untuk dicatat atau dikabarkan
  if (status_baru === hewan.status) return NextResponse.json({ success: true, status_baru })

  // Catat ke audit log
  const { error: logError } = await supabase.from('status_log').insert({
    id_hewan,
    id_user: access.userId,
    nama_user: access.namaUser,
    status_lama: hewan.status,
    status_baru,
  })
  if (logError) console.error('[status_log]', logError.code, logError.message)

  // Kosongkan catatan gagal antar supaya tidak "hidup lagi" saat hewan kembali SELESAI.
  // Disaring per status: pengantaran yang tercatat tepat setelah pemeriksaan di atas tidak ikut terhapus.
  if (mundurDariSelesai) {
    const { data: direset, error: resetError } = await supabase
      .from('jamaah')
      .update({
        status_antar: 'BELUM_DIANTAR',
        diantar_oleh: null,
        waktu_antar: null,
        keterangan_gagal: null,
      })
      .eq('id_hewan', id_hewan)
      .eq('status_antar', 'GAGAL_DIANTAR')
      .is('deleted_at', null)
      .select('id')
    if (resetError) return dbErrorResponse(resetError, 'Status berubah, tetapi data pengantaran gagal direset')
    if (direset.length) {
      // Service role: petugas status tidak berizin menulis riwayat pengantaran, tetapi reset ini tetap harus tercatat
      const { error: riwayatError } = await createServiceClient().from('pengantaran_log').insert(direset.map((j) => ({
        id_jamaah: j.id, id_workspace: workspaceId, id_user: access.userId, nama_user: access.namaUser,
        status_lama: 'GAGAL_DIANTAR', status_baru: 'BELUM_DIANTAR', keterangan: `Status ${hewan.kode_resi} dimundurkan`,
      })))
      if (riwayatError) console.error('[pengantaran_log]', riwayatError.code, riwayatError.message)
    }
  }

  // Ditunggu supaya panitia tahu pesan mana yang gagal. Statusnya sudah tersimpan, jadi tidak ikut batal.
  const wa = status_baru === 'SEDANG_DISEMBELIH' || status_baru === 'SELESAI'
    ? await amankanWa(kabariStatus(access, { ...hewan, url_dokumentasi: url_dokumentasi === undefined ? hewan.url_dokumentasi : url_dokumentasi || null }, status_baru, request.nextUrl.origin), id_hewan, hewan.kode_resi)
    : undefined
  return NextResponse.json({ success: true, status_baru, wa })
}

// PUT: tukar nomor kambing — swap jamaah antara dua slot kambing
export async function PUT(request: NextRequest) {
  const { access, response } = await requireApiAccess('data_hewan')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, tukarSchema)
  if (invalid) return invalid
  const { supabase } = access
  const { id_hewan_a, id_hewan_b } = body

  // Validasi kepemilikan, jenis, dan periode ada di dalam RPC (satu transaksi)
  const { error } = await supabase.rpc('tukar_kambing', { p_a: id_hewan_a, p_b: id_hewan_b })
  if (error?.code === 'P0002') return NextResponse.json({ error: error.message }, { status: 404 })
  if (error) return dbErrorResponse(error, 'Gagal menukar nomor kambing')

  const [{ data: hewan, error: e1 }, { data: jamaah, error: e2 }] = await Promise.all([
    supabase.from('hewan').select('id, kode_resi').in('id', [id_hewan_a, id_hewan_b]),
    supabase.from('jamaah').select('id, id_hewan').in('id_hewan', [id_hewan_a, id_hewan_b]).is('deleted_at', null),
  ])
  if (e1 || e2) return layananOffline()

  const kode = (id: string) => hewan.find((h) => h.id === id)?.kode_resi
  const isi = (id: string) => jamaah.filter((j) => j.id_hewan === id).map((j) => j.id)

  return NextResponse.json({
    success: true,
    swap: `${kode(id_hewan_a)} ↔ ${kode(id_hewan_b)}`,
    id_hewan_a, id_hewan_b,
    ids_moved_to_b: isi(id_hewan_b),
    ids_moved_to_a: isi(id_hewan_a),
  })
}

// DELETE: hapus hewan beserta semua jamaahnya (soft delete)
export async function DELETE(request: NextRequest) {
  const { access, response } = await requireApiAccess('data_hewan')
  if (response) return response
  const { supabase, workspaceId } = access

  const id = request.nextUrl.searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id wajib diisi' }, { status: 400 })

  // Pastikan hewan milik workspace ini
  const { data: hewan, error: hewanError } = await supabase
    .from('hewan')
    .select('id, kode_resi')
    .eq('id', id)
    .eq('id_workspace', workspaceId)
    .is('deleted_at', null)
    .maybeSingle()

  if (hewanError) return dbErrorResponse(hewanError, 'Gagal membaca data hewan')
  if (!hewan) return NextResponse.json({ error: 'Hewan tidak ditemukan' }, { status: 404 })

  // Hewan, jamaah, dan permintaan bagiannya dalam satu transaksi; ditolak bila ada daging yang sudah diterima
  const { data, error } = await supabase.rpc('hapus_hewan', { p_id: id })
  if (error) return dbErrorResponse(error, 'Hewan tidak dihapus')
  if (!data)
    return NextResponse.json({ error: 'Periode sudah diarsipkan, hewan tidak bisa dihapus' }, { status: 409 })

  return NextResponse.json({ success: true, ...data })
}
