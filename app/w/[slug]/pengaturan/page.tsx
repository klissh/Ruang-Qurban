import { dataOrThrow, requirePageAccess } from '@/lib/access'
import PengaturanClient from './PengaturanClient'
import type { Kurir, PengaturanDaftar } from '@/types'

export default async function PengaturanPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const { tab } = await searchParams
  const { supabase, workspaceId, workspace } = await requirePageAccess('super_admin')

  const [rolesRes, kurirRes, daftarRes] = await Promise.all([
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
      .select('pendaftaran_dibuka, harga_sapi_a, harga_sapi_b, harga_kambing, info_rekening, catatan_pendaftaran')
      .eq('id', workspaceId)
      .single(),
  ])

  return (
    <PengaturanClient
      tab={tab === 'role' || tab === 'kurir' ? tab : 'info'}
      workspace={{ id: workspaceId, ...workspace }}
      pengaturanDaftar={dataOrThrow(daftarRes) as PengaturanDaftar}
      roles={dataOrThrow(rolesRes) ?? []}
      kurirList={(dataOrThrow(kurirRes) as Kurir[]) ?? []}
    />
  )
}
