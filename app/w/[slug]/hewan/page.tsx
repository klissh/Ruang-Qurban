import { dataOrThrow, requirePageAccess } from '@/lib/access'
import TanpaPeriode from '@/components/ui/TanpaPeriode'
import HewanClient from './HewanClient'
import type { Periode } from '@/types'

export default async function HewanPage() {
  const { supabase, workspace, workspaceId: wid, role, isSuperAdmin } = await requirePageAccess('data_hewan')

  // Ambil periode aktif
  const periodeAktif = dataOrThrow(await supabase
    .from('periode_qurban')
    .select('*')
    .eq('id_workspace', wid)
    .eq('status', 'aktif')
    .maybeSingle())

  // Tidak ada periode aktif → tampilkan empty state
  if (!periodeAktif) {
    return <TanpaPeriode judul="Data Hewan Qurban" slug={workspace.slug} bisaBuat={isSuperAdmin} />
  }

  const periode = periodeAktif as Periode

  // Query hewan & jamaah hanya untuk periode aktif
  const [hewanRes, jamaahRes] = await Promise.all([
    supabase
    .from('hewan')
    .select('*')
    .eq('id_workspace', wid)
    .eq('periode_id', periode.id)
    .is('deleted_at', null)
    .order('jenis_hewan')
    .order('kode_resi'),
    supabase
    .from('jamaah')
    .select('*')
    .eq('id_workspace', wid)
    .eq('periode_id', periode.id)
    .is('deleted_at', null)
    .order('created_at'),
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
