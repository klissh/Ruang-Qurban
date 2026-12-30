import { dataOrThrow, getCachedActivePeriode, requirePageAccess } from '@/lib/access'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { KOLOM_ATURAN_PERMINTAAN, permintaanPeriode } from '@/lib/permintaanDb'
import type { AturanPermintaan } from '@/types'
import TanpaPeriode from '@/components/ui/TanpaPeriode'
import HewanClient from './HewanClient'

export default async function HewanPage() {
  const access = await requirePageAccess('data_hewan')
  const { supabase, workspace, workspaceId: wid, role, isSuperAdmin } = access

  const periode = dataOrThrow(await getCachedActivePeriode(wid))

  // Tidak ada periode aktif → tampilkan empty state
  if (!periode) {
    return <TanpaPeriode judul="Data Hewan Qurban" slug={workspace.slug} bisaBuat={isSuperAdmin} />
  }

  // Query hewan & jamaah hanya untuk periode aktif
  const [hewanRes, jamaahRes, permintaan, aturanRes, daftarRes] = await Promise.all([
    fetchAllRows((dari, sampai) => supabase
      .from('hewan')
      .select('id, kode_resi, kode_publik, jenis_hewan, status, sumber_hewan, status_penerimaan, nama_pengirim, no_hp_pengirim, ciri_fisik, nametag_terpasang, waktu_tiba, diterima_oleh, qr_token')
      .eq('id_workspace', wid)
      .eq('periode_id', periode.id)
      .is('deleted_at', null)
      .order('jenis_hewan')
      .order('kode_resi')
      .range(dari, sampai)),
    fetchAllRows((dari, sampai) => supabase
      .from('jamaah')
      .select('id, id_hewan, nama_lengkap, atas_nama, no_hp, alamat_lengkap, kode_jamaah, metode_ambil, catatan_khusus, qr_token, nominal_tagihan, nominal_terbayar, status_bayar, diverifikasi_oleh')
      .eq('id_workspace', wid)
      .eq('periode_id', periode.id)
      .is('deleted_at', null)
      .order('kode_jamaah')
      .order('id')
      .range(dari, sampai)),
    permintaanPeriode(access, periode.id),
    supabase.from('workspaces').select(KOLOM_ATURAN_PERMINTAAN).eq('id', wid).single(),
    fetchAllRows((dari, sampai) => supabase
      .from('pendaftaran_masuk')
      .select('kode_pendaftaran, id_jamaah_hasil, id_jamaah_hasil_list')
      .eq('id_workspace', wid)
      .eq('periode_id', periode.id)
      .eq('status', 'DISETUJUI')
      .order('id')
      .range(dari, sampai)),
  ])
  const hewanList = dataOrThrow(hewanRes) ?? []
  const jamaahList = dataOrThrow(jamaahRes) ?? []
  // id_jamaah_hasil: persetujuan sebelum migrasi 014 belum mengisi daftarnya
  const kodePendaftar = Object.fromEntries((dataOrThrow(daftarRes) ?? []).flatMap((d) =>
    [d.id_jamaah_hasil, ...d.id_jamaah_hasil_list].filter(Boolean).map((id: string) => [id, d.kode_pendaftaran as string])))

  return (
    <HewanClient
      hewanList={hewanList}
      jamaahList={jamaahList}
      permintaan={Object.fromEntries(permintaan)}
      kodePendaftar={kodePendaftar}
      jumlahCadangan={jamaahList.filter((j) => j.kode_jamaah?.startsWith('SAPI-A')).flatMap((j) => permintaan.get(j.id) ?? []).filter((p) => p.status === 'CADANGAN').length}
      aturan={dataOrThrow(aturanRes) as AturanPermintaan}
      workspaceId={wid}
      namaWorkspace={workspace.nama}
      periode={periode}
      userRole={role}
    />
  )
}
