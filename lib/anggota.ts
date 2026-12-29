import 'server-only'
import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { dbErrorResponse, type Access } from '@/lib/access'
import type { Role } from '@/types'

interface CustomRole { id: string; nama: string; is_super_admin: boolean }

/**
 * Custom role yang boleh diberikan pemanggil: harus milik workspace yang sama, dan role
 * Super Admin hanya boleh diberikan Super Admin (izin manajemen_anggota saja tidak cukup).
 */
export async function ambilRoleTujuan(
  service: ReturnType<typeof createServiceClient>, access: Access, id: string
): Promise<{ customRole: CustomRole; role: Role; response?: undefined } | { customRole?: undefined; role?: undefined; response: NextResponse }> {
  const { data, error } = await service
    .from('workspace_roles')
    .select('id, nama, is_super_admin')
    .eq('id', id)
    .eq('workspace_id', access.workspaceId)
    .maybeSingle<CustomRole>()

  if (error) return { response: dbErrorResponse(error, 'Gagal membaca role') }
  if (!data) return { response: NextResponse.json({ error: 'Role tidak ditemukan di workspace ini' }, { status: 404 }) }
  if (data.is_super_admin && !access.isSuperAdmin)
    return { response: NextResponse.json({ error: 'Hanya Super Admin yang bisa memberikan role Super Admin' }, { status: 403 }) }

  return { customRole: data, role: data.is_super_admin ? 'SUPER_ADMIN' : 'PETUGAS_LAPANGAN' }
}

/** Anggota workspace ini yang boleh diubah atau dikeluarkan pemanggil. Mengembalikan respons bila tidak boleh. */
export async function tolakUbahAnggota(
  service: ReturnType<typeof createServiceClient>, access: Access, userId: string
): Promise<NextResponse | null> {
  if (userId === access.userId)
    return NextResponse.json({ error: 'Tidak bisa mengubah atau menghapus akun sendiri' }, { status: 400 })

  const { data, error } = await service
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .eq('id_workspace', access.workspaceId)
    .maybeSingle()

  if (error) return dbErrorResponse(error, 'Gagal membaca data anggota')
  if (!data) return NextResponse.json({ error: 'User tidak ditemukan di workspace ini' }, { status: 404 })
  if (data.role === 'SUPER_ADMIN' && !access.isSuperAdmin)
    return NextResponse.json({ error: 'Hanya Super Admin yang bisa mengubah Super Admin lain' }, { status: 403 })
  return null
}
