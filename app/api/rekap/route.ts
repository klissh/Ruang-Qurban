import { NextResponse } from 'next/server'
import * as XLSX from 'xlsx'
import { dbErrorResponse, layananOffline, requireApiAccess } from '@/lib/access'
import { bacaPaket } from '@/lib/daftar'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { infoHewan, permintaanPerJamaah } from '@/lib/permintaan'
import { bacaPermintaan } from '@/lib/permintaanDb'
import { type HewanRekap, type JamaahRekap, susunRekap } from '@/lib/rekap'

// GET: rekap periode aktif untuk laporan akhir DKM (.xlsx). Dibuat di server, jadi browser tidak mengunduh pustaka xlsx.
export async function GET() {
  const { access, response } = await requireApiAccess('data_hewan')
  if (response) return response
  const { supabase, workspaceId, workspace } = access

  const { data: periode, error: periodeError } = await supabase
    .from('periode_qurban').select('id, tahun, nama_event').eq('id_workspace', workspaceId).eq('status', 'aktif').maybeSingle()
  if (periodeError) return dbErrorResponse(periodeError, 'Gagal membaca periode')
  if (!periode) return NextResponse.json({ error: 'Tidak ada periode aktif' }, { status: 409 })

  const [hewan, jamaah, daftar, permintaan, paket] = await Promise.all([
    fetchAllRows((dari, sampai) => supabase
      .from('hewan')
      .select('id, kode_resi, kode_publik, jenis_hewan, id_paket, status')
      .eq('id_workspace', workspaceId).eq('periode_id', periode.id).is('deleted_at', null)
      .order('kode_resi').order('id').range(dari, sampai)),
    fetchAllRows((dari, sampai) => supabase
      .from('jamaah')
      .select('id, id_hewan, kode_jamaah, nama_lengkap, atas_nama, no_hp, alamat_lengkap, metode_ambil, catatan_khusus, nominal_tagihan, nominal_terbayar, status_bayar, diverifikasi_oleh, diverifikasi_pada, status_antar, waktu_antar, diantar_oleh')
      .eq('id_workspace', workspaceId).eq('periode_id', periode.id).is('deleted_at', null)
      .order('kode_jamaah').order('id').range(dari, sampai)),
    fetchAllRows((dari, sampai) => supabase
      .from('pendaftaran_masuk')
      .select('kode_pendaftaran, id_jamaah_hasil_list')
      .eq('id_workspace', workspaceId).eq('periode_id', periode.id).eq('status', 'DISETUJUI')
      .order('id').range(dari, sampai)),
    bacaPermintaan(access, periode.id).catch(() => null),
    bacaPaket(access).catch(() => null),
  ])
  const error = hewan.error ?? jamaah.error ?? daftar.error
  if (error) return dbErrorResponse(error, 'Gagal menyusun rekap')
  if (!permintaan || !paket) return layananOffline()
  const per = permintaanPerJamaah(permintaan, infoHewan(hewan.data ?? [], paket))

  const kode = new Map((daftar.data ?? []).flatMap((d) => (d.id_jamaah_hasil_list as string[]).map((id) => [id, d.kode_pendaftaran as string])))

  const lembar = susunRekap({
    masjid: workspace.nama,
    periode: periode.nama_event ?? `Qurban ${periode.tahun}`,
    dibuat: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'long', timeStyle: 'short' }),
    paket,
    hewan: (hewan.data ?? []) as HewanRekap[],
    jamaah: (jamaah.data ?? []).map((j) => ({ ...j, permintaan: per.get(j.id), kode_lacak: kode.get(j.id) })) as JamaahRekap[],
  })
  const buku = XLSX.utils.book_new()
  for (const [nama, baris] of Object.entries(lembar)) {
    const isi = XLSX.utils.aoa_to_sheet(baris)
    // Lebar kolom mengikuti isi terpanjang, supaya langsung terbaca saat dibuka
    const kolom = Math.max(...baris.map((b) => b.length))
    isi['!cols'] = Array.from({ length: kolom }, (_, i) => ({ wch: Math.min(40, 2 + Math.max(...baris.map((b) => String(b[i] ?? '').length))) }))
    XLSX.utils.book_append_sheet(buku, isi, nama)
  }
  return new NextResponse(new Uint8Array(XLSX.write(buku, { type: 'buffer', bookType: 'xlsx', compression: true })), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="rekap-qurban-${periode.tahun}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  })
}
