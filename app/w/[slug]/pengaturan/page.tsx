import { dataOrThrow, requirePageAccess } from '@/lib/access'
import { KOLOM_PENGATURAN } from '@/lib/daftar'
import { kodeTerpakai } from '@/lib/permintaanDb'
import PengaturanClient from './PengaturanClient'
import type { Kurir, PengaturanDaftar } from '@/types'

export default async function PengaturanPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const { tab } = await searchParams
  const { supabase, workspaceId, workspace } = await requirePageAccess('super_admin')

  const [rolesRes, kurirRes, daftarRes, terpakai] = await Promise.all([
    supabase
      .from('workspace_roles')
      .select('id, nama, permissions, is_super_admin, created_at')
      .eq('workspace_id', workspaceId)
      .order('created_at'),
    supabase
      .from('kurir')
      .select('id, nama, no_hp')
      .eq('id_workspace', workspaceId)
      .order('nama'),
    supabase
      .from('workspaces')
      .select(KOLOM_PENGATURAN)
      .eq('id', workspaceId)
      .single(),
    tab === 'pendaftaran' ? kodeTerpakai({ supabase, workspaceId }) : new Map(),
  ])

  return (
    <PengaturanClient
      tab={tab === 'role' || tab === 'kurir' || tab === 'pendaftaran' ? tab : 'info'}
      workspace={{ id: workspaceId, ...workspace }}
      pengaturanDaftar={dataOrThrow(daftarRes) as PengaturanDaftar}
      itemTerpakai={terpakai}
      roles={dataOrThrow(rolesRes) ?? []}
      kurirList={(dataOrThrow(kurirRes) as Kurir[]) ?? []}
    />
  )
}
