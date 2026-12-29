import { dataOrThrow, requirePageAccess } from '@/lib/access'
import TanpaPeriode from '@/components/ui/TanpaPeriode'
import StatusClient from './StatusClient'

export default async function StatusPage() {
  const { supabase, workspaceId, workspace, isSuperAdmin } = await requirePageAccess('status')

  const periodeAktif = dataOrThrow(await supabase
    .from('periode_qurban')
    .select('id')
    .eq('id_workspace', workspaceId)
    .eq('status', 'aktif')
    .maybeSingle())

  if (!periodeAktif) return <TanpaPeriode judul="Progres Sembelih" slug={workspace.slug} bisaBuat={isSuperAdmin} />

  const hewan = dataOrThrow(await supabase
    .from('hewan')
    .select('id, kode_resi, jenis_hewan, status, url_dokumentasi')
    .eq('id_workspace', workspaceId)
    .eq('periode_id', periodeAktif.id)
    .is('deleted_at', null)
    .order('jenis_hewan')
    .order('kode_resi'))

  return <StatusClient hewanList={hewan ?? []} />
}
