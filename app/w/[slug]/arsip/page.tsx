import { dataOrThrow, requirePageAccess } from '@/lib/access'
import type { Periode } from '@/types'
import ArsipPageClient from './ArsipPageClient'

export default async function ArsipPage() {
  const { supabase, workspaceId, workspace, isSuperAdmin } = await requirePageAccess('arsip')

  const allPeriode = dataOrThrow(await supabase
    .from('periode_qurban')
    .select('id, tahun, nama_event, status, diarsipkan_pada')
    .eq('id_workspace', workspaceId)
    .order('tahun', { ascending: false }))

  const periode = (allPeriode ?? []) as Periode[]

  return (
    <ArsipPageClient
      periodeList={periode}
      isSuperAdmin={isSuperAdmin}
      slug={workspace.slug}
    />
  )
}
