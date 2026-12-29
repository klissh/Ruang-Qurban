import { dataOrThrow, requirePageAccess } from '@/lib/access'
import PengaturanClient from './PengaturanClient'
import type { Kurir } from '@/types'

export default async function PengaturanPage() {
  const { supabase, workspaceId, workspace } = await requirePageAccess('super_admin')

  const [rolesRes, kurirRes] = await Promise.all([
    supabase
      .from('workspace_roles')
      .select('id, nama, permissions, is_super_admin, created_at')
      .eq('workspace_id', workspaceId)
      .order('created_at'),
    supabase
      .from('kurir')
      .select('id, nama, no_hp, created_at, updated_at')
      .eq('id_workspace', workspaceId)
      .order('nama'),
  ])

  return (
    <PengaturanClient
      workspace={{ id: workspaceId, ...workspace }}
      roles={dataOrThrow(rolesRes) ?? []}
      kurirList={(dataOrThrow(kurirRes) as Kurir[]) ?? []}
    />
  )
}
