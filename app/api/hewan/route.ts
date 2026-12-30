import { after, NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, layananOffline, parseBody, requireApiAccess } from '@/lib/access'
import { notifikasiJamaahHewan } from '@/lib/fonnte'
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

  // Kirim notifikasi WhatsApp jika status SEDANG_DISEMBELIH atau SELESAI
  if (status_baru === 'SEDANG_DISEMBELIH' || status_baru === 'SELESAI') {
    const { data: jamaahList } = await supabase
      .from('jamaah')
      .select('id, nama_lengkap, no_hp')
      .eq('id_hewan', id_hewan)
      .is('deleted_at', null)

    if (jamaahList?.length) {
      // Kode sapi patungan milik keluarga pertama, jadi tiap keluarga dikirimi kodenya sendiri.
      // Service role: petugas status tidak berizin membaca pendaftaran
      const { data: daftar, error: daftarError } = await createServiceClient().from('pendaftaran_masuk')
        .select('kode_pendaftaran, id_jamaah_hasil_list').eq('id_workspace', workspaceId).overlaps('id_jamaah_hasil_list', jamaahList.map((j) => j.id))
      const kodeLacak = (id: string) => daftar?.find((d) => d.id_jamaah_hasil_list.includes(id))?.kode_pendaftaran ?? hewan.kode_publik
      // after(): Vercel menunggu pengiriman selesai walau respons sudah dikirim
      // Pencarian kode gagal: lebih baik tidak mengirim daripada mengirim kode keluarga lain
      if (daftarError) console.error('[pendaftaran_masuk] WA status tidak dikirim', daftarError.code, daftarError.message)
      else after(() => notifikasiJamaahHewan({
        jamaahList: jamaahList.map((j) => ({ nama_lengkap: j.nama_lengkap, no_hp: j.no_hp, kodeLacak: kodeLacak(j.id) })),
        kodeResi: hewan.kode_resi,
        status: status_baru,
        namaWorkspace: access.workspace.nama,
        baseUrl: process.env.NEXT_PUBLIC_BASE_URL ?? request.nextUrl.origin,
        demo: access.workspace.is_demo,
        adaDokumentasi: !!(url_dokumentasi === undefined ? hewan.url_dokumentasi : url_dokumentasi),
      }))
    }
  }

  return NextResponse.json({ success: true, status_baru })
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

// DELETE: hapus hewan + cascade soft delete semua jamaahnya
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

  const now = new Date().toISOString()

  // Soft delete semua jamaah aktif di hewan ini
  const { error: jamaahError } = await supabase
    .from('jamaah')
    .update({ deleted_at: now })
    .eq('id_hewan', id)
    .is('deleted_at', null)
  if (jamaahError) return dbErrorResponse(jamaahError, 'Gagal menghapus jamaah')

  // Soft delete hewan
  const { data: deleted, error } = await supabase
    .from('hewan')
    .update({ deleted_at: now })
    .eq('id', id)
    .select('id')
  if (error) return dbErrorResponse(error, 'Gagal menghapus hewan')
  if (!deleted.length)
    return NextResponse.json({ error: 'Periode sudah diarsipkan, hewan tidak bisa dihapus' }, { status: 409 })

  return NextResponse.json({ success: true, kode_resi: hewan.kode_resi })
}
