import type { Role } from '@/types'

// Satu sumber izin untuk halaman, API, dan sidebar.
// Aturannya harus sama dengan fungsi has_perm() di supabase/migrations/008_hardening.sql:
//   full = boleh menulis, visitor = hanya melihat, none = tidak boleh membuka.
// Anggota tanpa custom role (misalnya role-nya dihapus) tidak punya izin apa pun.

export type PageAccess = 'full' | 'visitor' | 'none'

export const PERMISSION_KEYS = [
  'analitik', 'data_hewan', 'status', 'pengantaran', 'log', 'arsip', 'manajemen_anggota',
] as const
export type PermissionKey = (typeof PERMISSION_KEYS)[number]
export type WorkspacePermissions = Record<PermissionKey, PageAccess>

const HALAMAN: Record<PermissionKey, string> = {
  analitik: 'analitik', data_hewan: 'hewan', status: 'status', pengantaran: 'pengantaran',
  log: 'log', arsip: 'arsip', manajemen_anggota: 'panitia',
}

export function resolvePermissions(
  role: Role,
  rolePermissions: Record<string, unknown> | null | undefined
): WorkspacePermissions {
  const akses = (key: PermissionKey): PageAccess => {
    if (role === 'SUPER_ADMIN') return 'full'
    const nilai = rolePermissions?.[key]
    if (nilai === 'full') return 'full'
    return nilai === 'visitor' && key !== 'manajemen_anggota' ? 'visitor' : 'none'
  }
  return Object.fromEntries(PERMISSION_KEYS.map((k) => [k, akses(k)])) as WorkspacePermissions
}

/** Halaman pertama yang boleh dibuka, atau null bila tidak ada satu pun. */
export function halamanAwal(permissions: WorkspacePermissions): string | null {
  const key = PERMISSION_KEYS.find((k) => permissions[k] !== 'none')
  return key ? HALAMAN[key] : null
}
