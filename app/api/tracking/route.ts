import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { dataOrThrow, layananOffline } from '@/lib/access'
import { kontakTautan } from '@/lib/daftar'
import { LayananOfflineError } from '@/lib/errors'
import { kodeSah, PESAN_FORMAT_KODE, PESAN_KODE_TIDAK_ADA } from '@/lib/kodeLacak'
import { alasanBaku } from '@/lib/lapangan'
import { namaPaket } from '@/lib/paket'
import { jatahDaging } from '@/lib/pendaftaran'
import { hashIp } from '@/lib/tracking-code'
import type { HewanLacak, JenisHewan, Paket, StatusDaftar } from '@/types'

// Route ini selalu dieksekusi fresh — tracking publik bergantung pada polling 30 detik
export const dynamic = 'force-dynamic'
export const revalidate = 0

const KOLOM_HEWAN = 'id, kode_resi, jenis_hewan, status, url_dokumentasi, id_workspace, periode_id, paket_qurban(kode_huruf, nama)'
interface BarisHewan extends Omit<HewanLacak, 'jamaah' | 'paket'> { paket_qurban: Pick<Paket, 'kode_huruf' | 'nama'> | null; id: string; jenis_hewan: JenisHewan; id_workspace: string; periode_id: string }

export async function GET(request: NextRequest) {
  const kode = request.nextUrl.searchParams.get('kode')?.trim().toUpperCase() ?? ''
  if (!kodeSah(kode)) return NextResponse.json({ error: PESAN_FORMAT_KODE }, { status: 400 })

  // shortcut: IPv6 dihitung per alamat, bukan per blok /64; cukup selama kodenya 59 bit
  const ip = hashIp(request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1')
  const supabase = createServiceClient()
  try {
    const batas = dataOrThrow(await supabase.rpc('check_tracking_rate_limit', { p_ip_hash: ip })) as { allowed: boolean; retry_after_sec: number }
    if (!batas.allowed) {
      return NextResponse.json({ error: 'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.' }, { status: 429, headers: { 'Retry-After': String(batas.retry_after_sec) } })
    }
    const data = await cari(kode)
    if (data) return NextResponse.json({ data })
    // Satu jawaban untuk semua sebab, supaya kode tidak bisa ditebak dari bedanya pesan
    dataOrThrow(await supabase.rpc('record_tracking_failure', { p_ip_hash: ip }))
    return NextResponse.json({ error: PESAN_KODE_TIDAK_ADA }, { status: 404 })
  } catch (e) {
    // DB mati tidak boleh tampil sebagai "kode tidak ditemukan"
    if (e instanceof LayananOfflineError) return layananOffline()
    throw e
  }
}

/** null = kode tidak ada. Kode hewan tidak dikembalikan, karena di sapi patungan itu kode keluarga lain. No. HP, alamat, pembayaran, dan alasan penolakan tidak pernah ikut dibaca di sini. */
async function cari(kode: string) {
  // Service role digunakan di sini secara intentional: endpoint ini publik (tidak ada
  // sesi user) dan anon sengaja tidak punya akses tabel apa pun.
  const supabase = createServiceClient()
  const [hewanRes, daftarRes] = await Promise.all([
    supabase.from('hewan').select(KOLOM_HEWAN).eq('kode_publik', kode).is('deleted_at', null).maybeSingle(),
    supabase.from('pendaftaran_masuk')
      .select('status, kode_paket_snapshot, nama_paket_snapshot, paket_qurban(porsi, jenis_hewan), nama_lengkap, atas_nama, daftar_pengqurban, jumlah_slot, id_workspace, id_jamaah_hasil, id_jamaah_hasil_list, id_hewan_hasil_list')
      .eq('kode_pendaftaran', kode).maybeSingle(),
  ])
  const hewanKode = dataOrThrow(hewanRes) as unknown as BarisHewan | null
  const d = dataOrThrow(daftarRes)

  // Satu kode bisa milik pendaftaran sekaligus hewannya. Jamaahnya diikuti lebih dulu,
  // karena panitia bisa memindahkan atau menukarnya ke hewan lain setelah disetujui.
  if (d?.status === 'DISETUJUI') {
    const idJamaah: string[] = d.id_jamaah_hasil_list.length ? d.id_jamaah_hasil_list : d.id_jamaah_hasil ? [d.id_jamaah_hasil] : []
    const jamaah: { id_hewan: string | null }[] = dataOrThrow(await supabase.from('jamaah').select('id_hewan').in('id', idJamaah).is('deleted_at', null)) ?? []
    const idKini = [...new Set(jamaah.flatMap((j) => j.id_hewan ?? []))]
    const hewan = (dataOrThrow(await supabase
      .from('hewan').select(KOLOM_HEWAN).in('id', idKini.length ? idKini : d.id_hewan_hasil_list)
      .eq('id_workspace', d.id_workspace).is('deleted_at', null).order('kode_resi')) ?? []) as unknown as BarisHewan[]
    if (hewan.length) {
      const { utama, semua } = await susunTracking(hewan)
      return { ...utama, dari_kode_pendaftaran: kode, daftar_hewan: semua }
    }
  }
  if (hewanKode) return (await susunTracking([hewanKode])).utama
  if (!d) return null

  const ws = dataOrThrow(await supabase
    .from('workspaces').select('nama, cp_panitia, info_porsi').eq('id', d.id_workspace).is('deleted_at', null).maybeSingle())
  if (!ws) return null
  const umum = { mode: 'PENDAFTARAN' as const, nama_masjid: ws.nama, cp_panitia: kontakTautan(ws.cp_panitia) }
  if (d.status !== 'MENUNGGU') return { ...umum, status: d.status as 'DITOLAK' | 'DISETUJUI' } satisfies StatusDaftar // DISETUJUI: hewannya sudah dihapus panitia
  const nama = (d.daftar_pengqurban as { atas_nama: string }[]).map((o) => o.atas_nama)
  const paket = d.paket_qurban as unknown as Pick<Paket, 'porsi' | 'jenis_hewan'>
  return {
    ...umum, status: 'MENUNGGU', kode_pendaftaran: kode, paket: namaPaket({ kode_huruf: d.kode_paket_snapshot, nama: d.nama_paket_snapshot }), jumlah_slot: d.jumlah_slot,
    daftar_nama: nama.length ? nama : [d.atas_nama ?? d.nama_lengkap], // baris lama sebelum migrasi 014
    porsi_info: jatahDaging({ ...paket, porsi: paket.porsi ?? (paket.jenis_hewan === 'SAPI' ? ws.info_porsi : null) }),
  } satisfies StatusDaftar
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
      .select('nama_lengkap, atas_nama, kode_jamaah, status_antar, diantar_oleh, keterangan_gagal, id_hewan')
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
    kode_resi: h.kode_resi, status: h.status, url_dokumentasi: h.url_dokumentasi, paket: h.paket_qurban && namaPaket(h.paket_qurban),
    jamaah: jamaah.flatMap(({ id_hewan, ...j }) => id_hewan === h.id ? [{ ...j, keterangan_gagal: alasanBaku(j.keterangan_gagal) }] : []),
  }))
  return { semua, utama: { ...semua[0], jenis_hewan, nama_workspace: workspace?.nama ?? '', workspace_stats: workspaceStats } }
}
