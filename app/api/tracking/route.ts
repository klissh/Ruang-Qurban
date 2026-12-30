import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { dataOrThrow, layananOffline } from '@/lib/access'
import { kontakTautan } from '@/lib/daftar'
import { LayananOfflineError } from '@/lib/errors'
import { KODE_DAFTAR, KODE_RESI, PESAN_FORMAT_KODE } from '@/lib/kodeLacak'
import { jatahDaging } from '@/lib/pendaftaran'
import type { HewanLacak, JenisHewan, StatusDaftar } from '@/types'

// Route ini selalu dieksekusi fresh — tracking publik bergantung pada polling 30 detik
export const dynamic = 'force-dynamic'
export const revalidate = 0

const KOLOM_HEWAN = 'id, kode_publik, kode_resi, jenis_hewan, status, url_dokumentasi, id_workspace, periode_id'
interface BarisHewan extends Omit<HewanLacak, 'jamaah'> { id: string; jenis_hewan: JenisHewan; id_workspace: string; periode_id: string }

const tidakAda = (error: string) => NextResponse.json({ error }, { status: 404 })

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get('kode')?.trim().toUpperCase() ?? ''

  try {
    if (KODE_RESI.test(raw)) return await cariResi(raw)
    if (KODE_DAFTAR.test(raw)) return await cariPendaftaran(raw)
  } catch (e) {
    // DB mati tidak boleh tampil sebagai "resi tidak ditemukan"
    if (e instanceof LayananOfflineError) return layananOffline()
    throw e
  }
  return NextResponse.json({ error: PESAN_FORMAT_KODE }, { status: 400 })
}

async function cariResi(raw: string) {
  // Service role digunakan di sini secara intentional: endpoint ini publik (tidak ada
  // sesi user) dan anon sengaja tidak punya akses tabel apa pun.
  // Dicari lewat kode_publik, bukan kode_resi, untuk keamanan.
  const hewan: BarisHewan | null = dataOrThrow(await createServiceClient()
    .from('hewan').select(KOLOM_HEWAN).eq('kode_publik', raw).is('deleted_at', null).maybeSingle())
  if (!hewan) return tidakAda('Resi tidak ditemukan. Periksa kembali kode Anda.')

  const { utama } = await susunTracking([hewan])
  return NextResponse.json({ data: utama })
}

/** Kode dari tanda terima formulir publik. No. HP, alamat, dan bukti transfer tidak pernah ikut dibaca di sini. */
async function cariPendaftaran(raw: string) {
  const supabase = createServiceClient()
  const d = dataOrThrow(await supabase
    .from('pendaftaran_masuk')
    .select('status, jenis_pilihan, nama_lengkap, atas_nama, daftar_pengqurban, jumlah_slot, alasan_tolak, id_workspace, id_jamaah_hasil, id_jamaah_hasil_list, id_hewan_hasil_list')
    .eq('kode_pendaftaran', raw)
    .maybeSingle())
  if (!d) return tidakAda('Kode pendaftaran tidak ditemukan. Periksa kembali kode di tanda terima Anda.')

  if (d.status === 'DISETUJUI') {
    // Hewan dibaca dari jamaahnya dulu: panitia bisa memindahkan jamaah ke hewan lain setelah disetujui
    const idJamaah: string[] = d.id_jamaah_hasil_list.length ? d.id_jamaah_hasil_list : d.id_jamaah_hasil ? [d.id_jamaah_hasil] : []
    const jamaah: { id_hewan: string | null }[] = dataOrThrow(await supabase.from('jamaah').select('id_hewan').in('id', idJamaah).is('deleted_at', null)) ?? []
    const idKini = [...new Set(jamaah.flatMap((j) => j.id_hewan ?? []))]
    const hewan: BarisHewan[] = dataOrThrow(await supabase
      .from('hewan').select(KOLOM_HEWAN).in('id', idKini.length ? idKini : d.id_hewan_hasil_list)
      .eq('id_workspace', d.id_workspace).is('deleted_at', null).order('kode_resi')) ?? []
    if (hewan.length) {
      const { utama, semua } = await susunTracking(hewan)
      return NextResponse.json({ data: { ...utama, dari_kode_pendaftaran: raw, daftar_hewan: semua } })
    }
  }

  const ws = dataOrThrow(await supabase
    .from('workspaces').select('nama, cp_panitia, info_porsi, porsi_sapi, porsi_kambing').eq('id', d.id_workspace).is('deleted_at', null).maybeSingle())
  if (!ws) return tidakAda('Masjid untuk pendaftaran ini sudah tidak aktif.')
  const umum = { mode: 'PENDAFTARAN' as const, nama_masjid: ws.nama, cp_panitia: kontakTautan(ws.cp_panitia) }
  const nama = (d.daftar_pengqurban as { atas_nama: string }[]).map((o) => o.atas_nama)
  const data: StatusDaftar = d.status === 'MENUNGGU' ? {
    ...umum, status: 'MENUNGGU', kode_pendaftaran: raw, jenis_pilihan: d.jenis_pilihan, jumlah_slot: d.jumlah_slot,
    daftar_nama: nama.length ? nama : [d.atas_nama ?? d.nama_lengkap], // baris lama sebelum migrasi 014
    porsi_info: jatahDaging({ ...ws, porsi_sapi: ws.porsi_sapi ?? ws.info_porsi }, d.jenis_pilihan),
  } : d.status === 'DITOLAK' ? { ...umum, status: 'DITOLAK', alasan_tolak: d.alasan_tolak }
    : { ...umum, status: 'DISETUJUI' } // hewannya sudah dihapus panitia
  return NextResponse.json({ data })
}

/** Data tracking untuk satu atau beberapa hewan dari masjid dan periode yang sama. */
async function susunTracking(hewan: BarisHewan[]) {
  const supabase = createServiceClient()
  const [{ id_workspace, periode_id, jenis_hewan }] = hewan

  // Ambil daftar jamaah — hanya field yang diperlukan untuk display publik
  // (no_hp dan alamat_lengkap sengaja tidak diambil)
  const [jamaahRes, workspaceRes, periodeRes] = await Promise.all([
    supabase
      .from('jamaah')
      .select('id, nama_lengkap, atas_nama, kode_jamaah, status_antar, diantar_oleh, keterangan_gagal, id_hewan')
      .in('id_hewan', hewan.map((h) => h.id))
      .is('deleted_at', null)
      .order('kode_jamaah'),
    supabase
      .from('workspaces')
      .select('nama')
      .eq('id', id_workspace)
      .maybeSingle(),
    // Periode hewan ini, bukan periode aktif: kode tahun lalu menampilkan angka tahun lalu
    supabase
      .from('periode_qurban')
      .select('id, tahun, nama_event')
      .eq('id', periode_id)
      .maybeSingle(),
  ])
  const jamaah = dataOrThrow(jamaahRes) ?? []
  const workspace = dataOrThrow(workspaceRes)
  const periode = dataOrThrow(periodeRes)

  // Hitung total hewan + jamaah pada periode hewan ini
  let workspaceStats = { totalSapi: 0, totalKambing: 0, totalJamaah: 0, labelPeriode: '' }
  if (periode) {
    // Dihitung di database: tidak terkena batas 1.000 baris dan tidak mengirim satu baris pun
    const hitung = (tabel: 'hewan' | 'jamaah') => supabase
      .from(tabel)
      .select('id', { count: 'exact', head: true })
      .eq('id_workspace', id_workspace)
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

  const semua: HewanLacak[] = hewan.map((h) => ({
    kode_publik: h.kode_publik, kode_resi: h.kode_resi, status: h.status, url_dokumentasi: h.url_dokumentasi,
    jamaah: jamaah.flatMap(({ id_hewan, ...j }) => id_hewan === h.id ? [j] : []),
  }))
  return { semua, utama: { ...semua[0], jenis_hewan, nama_workspace: workspace?.nama ?? '', workspace_stats: workspaceStats } }
}
