import { dataOrThrow, requirePageAccess } from '@/lib/access'
import StatusClient from './StatusClient'

function NoPeriodeState() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '60vh', gap: 12, textAlign: 'center', padding: 24 }}>
      <p style={{ fontSize: 18, fontWeight: 700, color: 'rgba(255,255,255,0.6)', margin: 0 }}>Tidak Ada Periode Aktif</p>
      <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.28)', margin: 0 }}>Data akan muncul setelah periode aktif tersedia.</p>
    </div>
  )
}

export default async function StatusPage() {
  const { supabase, workspaceId } = await requirePageAccess('status')

  const periodeAktif = dataOrThrow(await supabase
    .from('periode_qurban')
    .select('id')
    .eq('id_workspace', workspaceId)
    .eq('status', 'aktif')
    .maybeSingle())

  if (!periodeAktif) return <NoPeriodeState />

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
