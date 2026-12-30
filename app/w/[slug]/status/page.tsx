import { dataOrThrow, getCachedActivePeriode, requirePageAccess } from '@/lib/access'
import { fetchAllRows } from '@/lib/fetchAllRows'
import TanpaPeriode from '@/components/ui/TanpaPeriode'
import StatusClient from './StatusClient'

export default async function StatusPage() {
  const { supabase, workspaceId, workspace, isSuperAdmin } = await requirePageAccess('status')

  const periodeAktif = dataOrThrow(await getCachedActivePeriode(workspaceId))

  if (!periodeAktif) return <TanpaPeriode judul="Progres Sembelih" slug={workspace.slug} bisaBuat={isSuperAdmin} />

  const hewan = dataOrThrow(await fetchAllRows((dari, sampai) => supabase
    .from('hewan')
    .select('id, kode_resi, jenis_hewan, status, url_dokumentasi, sumber_hewan, status_penerimaan, nama_pengirim, no_hp_pengirim, ciri_fisik, nametag_terpasang, waktu_tiba, diterima_oleh')
    .eq('id_workspace', workspaceId)
    .eq('periode_id', periodeAktif.id)
    .is('deleted_at', null)
    .order('jenis_hewan')
    .order('kode_resi')
    .range(dari, sampai)))

  return <StatusClient hewanList={hewan ?? []} />
}
