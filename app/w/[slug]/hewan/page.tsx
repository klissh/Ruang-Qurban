import { dataOrThrow, getCachedActivePeriode, requirePageAccess } from '@/lib/access'
import { fetchAllRows } from '@/lib/fetchAllRows'
import TanpaPeriode from '@/components/ui/TanpaPeriode'
import HewanClient from './HewanClient'

export default async function HewanPage() {
  const { supabase, workspace, workspaceId: wid, role, isSuperAdmin } = await requirePageAccess('data_hewan')

  const periode = dataOrThrow(await getCachedActivePeriode(wid))

  // Tidak ada periode aktif → tampilkan empty state
  if (!periode) {
    return <TanpaPeriode judul="Data Hewan Qurban" slug={workspace.slug} bisaBuat={isSuperAdmin} />
  }

  // Query hewan & jamaah hanya untuk periode aktif
  const [hewanRes, jamaahRes] = await Promise.all([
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
  ])
  const hewanList = dataOrThrow(hewanRes) ?? []
  const jamaahList = dataOrThrow(jamaahRes) ?? []

  return (
    <HewanClient
      hewanList={hewanList}
      jamaahList={jamaahList}
      workspaceId={wid}
      namaWorkspace={workspace.nama}
      periode={periode}
      userRole={role}
    />
  )
}
