import { dataOrThrow, requirePageAccess } from '@/lib/access'
import PanitiaClient from './PanitiaClient'
import type { AnggotaRow } from './PanitiaClient'

export default async function PanitiaPage() {
  const { supabase, workspaceId, workspace, userId, isSuperAdmin } = await requirePageAccess('manajemen_anggota')

  const [anggotaRes, rolesRes] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, nama_lengkap, role, email, created_at, workspace_role_id, workspace_roles(id, nama)')
      .eq('id_workspace', workspaceId)
      .order('nama_lengkap'),
    supabase
      .from('workspace_roles')
      .select('id, nama, is_super_admin')
      .eq('workspace_id', workspaceId)
      .order('created_at'),
  ])
  const anggotaRaw = dataOrThrow(anggotaRes)
  const workspaceRoles = dataOrThrow(rolesRes)

  // Supabase mengembalikan relasi sebagai array — normalkan ke single object | null
  const anggota: AnggotaRow[] = (anggotaRaw ?? []).map((a) => ({
    ...a,
    workspace_roles: Array.isArray(a.workspace_roles)
      ? (a.workspace_roles[0] ?? null)
      : (a.workspace_roles ?? null),
  }))

  return (
    <PanitiaClient
      anggotaList={anggota}
      // Hanya Super Admin yang boleh memberikan role Super Admin (aturan sama di API)
      workspaceRoles={(workspaceRoles ?? []).filter((r) => isSuperAdmin || !r.is_super_admin)}
      currentUserId={userId}
      isSuperAdmin={isSuperAdmin}
      slug={workspace.slug}
    />
  )
}
