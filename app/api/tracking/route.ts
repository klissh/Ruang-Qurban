import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { dataOrThrow, layananOffline } from '@/lib/access'
import { LayananOfflineError } from '@/lib/errors'

// Route ini selalu dieksekusi fresh — tracking publik bergantung pada polling 30 detik
export const dynamic = 'force-dynamic'
export const revalidate = 0

// Karakter valid untuk kode_publik (format: XXXX-XXXX, 9 karakter termasuk dash)
const KODE_REGEX = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get('kode')?.trim().toUpperCase() ?? ''

  // Validasi format ketat — tolak input yang tidak sesuai format kode_publik
  if (!KODE_REGEX.test(raw)) {
    return NextResponse.json(
      { error: 'Format kode tidak valid. Gunakan format: XXXX-XXXX' },
      { status: 400 }
    )
  }

  try {
    return await cariResi(raw)
  } catch (e) {
    // DB mati tidak boleh tampil sebagai "resi tidak ditemukan"
    if (e instanceof LayananOfflineError) return layananOffline()
    throw e
  }
}

async function cariResi(raw: string) {
  // Service role digunakan di sini secara intentional: endpoint ini publik (tidak ada
  // sesi user) dan anon sengaja tidak punya akses tabel apa pun.
  const supabase = createServiceClient()

  // Cari hewan berdasarkan kode_publik (bukan kode_resi, untuk keamanan)
  const hewan = dataOrThrow(await supabase
    .from('hewan')
    .select('id, kode_resi, jenis_hewan, status, url_dokumentasi, id_workspace')
    .eq('kode_publik', raw)
    .is('deleted_at', null)
    .maybeSingle())

  if (!hewan) {
    return NextResponse.json(
      { error: 'Resi tidak ditemukan. Periksa kembali kode Anda.' },
      { status: 404 }
    )
  }

  // Ambil daftar jamaah — hanya field yang diperlukan untuk display publik
  // (no_hp dan alamat_lengkap sengaja tidak diambil)
  const [jamaahRes, workspaceRes, periodeRes] = await Promise.all([
    supabase
      .from('jamaah')
      .select('id, nama_lengkap, atas_nama, kode_jamaah, status_antar, diantar_oleh, keterangan_gagal')
      .eq('id_hewan', hewan.id)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .order('kode_jamaah'),
    supabase
      .from('workspaces')
      .select('nama')
      .eq('id', hewan.id_workspace)
      .maybeSingle(),
    // Periode aktif workspace ini (untuk scope stats)
    supabase
      .from('periode_qurban')
      .select('id, tahun, nama_event')
      .eq('id_workspace', hewan.id_workspace)
      .eq('status', 'aktif')
      .maybeSingle(),
  ])
  const jamaah = dataOrThrow(jamaahRes)
  const workspace = dataOrThrow(workspaceRes)
  const periode = dataOrThrow(periodeRes)

  // Hitung total hewan + jamaah di workspace (periode aktif)
  let workspaceStats = { totalSapi: 0, totalKambing: 0, totalJamaah: 0, labelPeriode: '' }
  if (periode) {
    // Dihitung di database: tidak terkena batas 1.000 baris dan tidak mengirim satu baris pun
    const hitung = (tabel: 'hewan' | 'jamaah') => supabase
      .from(tabel)
      .select('id', { count: 'exact', head: true })
      .eq('id_workspace', hewan.id_workspace)
      .eq('periode_id', periode.id)
      .is('deleted_at', null)
    const [sapi, kambing, jamaahSemua] = await Promise.all([
      hitung('hewan').eq('jenis_hewan', 'SAPI'),
      hitung('hewan').eq('jenis_hewan', 'KAMBING'),
      hitung('jamaah'),
    ])

    workspaceStats = {
      totalSapi:    sapi.count ?? 0,
      totalKambing: kambing.count ?? 0,
      totalJamaah:  jamaahSemua.count ?? 0,
      labelPeriode: periode.nama_event ?? `Qurban ${periode.tahun}`,
    }
  }

  return NextResponse.json({
    data: {
      kode_resi: hewan.kode_resi,
      jenis_hewan: hewan.jenis_hewan,
      status: hewan.status,
      url_dokumentasi: hewan.url_dokumentasi,
      nama_workspace: workspace?.nama ?? '',
      jamaah: jamaah ?? [],
      workspace_stats: workspaceStats,
    }
  })
}
