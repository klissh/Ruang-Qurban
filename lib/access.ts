import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { NextResponse } from 'next/server'
import type { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { getUserBerbatas } from '@/lib/supabase/fetch'
import { resolvePermissions, type PermissionKey, type WorkspacePermissions } from '@/lib/permissions'
import { LayananOfflineError, PESAN_LAYANAN_OFFLINE } from '@/lib/errors'
import type { Role } from '@/types'

interface DbError { message: string; code?: string }

export interface Access {
  supabase: Awaited<ReturnType<typeof createClient>>
  userId: string
  namaUser: string
  role: Role
  roleName: string | null
  isSuperAdmin: boolean
  permissions: WorkspacePermissions
  workspaceId: string
  workspace: { nama: string; slug: string; created_at: string; is_demo: boolean }
}

type Sesi =
  | { status: 'tamu' | 'tanpa_workspace'; access?: undefined }
  | { status: 'anggota'; access: Access }

/** Ambil data hasil query; lempar LayananOfflineError bila query gagal, supaya tidak tampil sebagai "data kosong". */
export function dataOrThrow<T>({ data, error }: { data: T; error: DbError | null }): T {
  if (error) {
    console.error('[db]', error.code, error.message)
    throw new LayananOfflineError(error.message)
  }
  return data
}

// cache(): layout dan page dalam satu request berbagi hasil yang sama
export const loadSesi = cache(async (): Promise<Sesi> => {
  const supabase = await createClient()
  const { user, offline } = await getUserBerbatas(supabase)
  if (offline) throw new LayananOfflineError('auth')
  if (!user) return { status: 'tamu' }

  const profile = dataOrThrow(await supabase
    .from('profiles')
    .select('nama_lengkap, role, id_workspace, workspace_roles(nama, permissions), workspaces(nama, slug, created_at, is_demo)')
    .eq('id', user.id)
    .maybeSingle())

  // Relasi many-to-one: PostgREST mengembalikan objek, tetapi tipe bawaannya array
  const workspace = profile?.workspaces as unknown as Access['workspace'] | null
  const customRole = profile?.workspace_roles as unknown as { nama: string; permissions: Record<string, unknown> } | null
  // Pengunjung anonim yang belum terpasang ke demo bukan calon panitia, jadi tidak diarahkan ke /waiting
  if (!profile?.id_workspace || !workspace) return { status: user.is_anonymous ? 'tamu' : 'tanpa_workspace' }

  const role = profile.role as Role
  return {
    status: 'anggota',
    access: {
      supabase,
      userId: user.id,
      namaUser: profile.nama_lengkap,
      role,
      roleName: customRole?.nama ?? null,
      isSuperAdmin: role === 'SUPER_ADMIN',
      permissions: resolvePermissions(role, customRole?.permissions),
      workspaceId: profile.id_workspace,
      workspace,
    },
  }
})

/** Periode aktif workspace; hasilnya dipakai bersama oleh layout dan halaman. */
export const getCachedActivePeriode = cache(async (workspaceId: string) => {
  const { supabase } = await requireMember()
  return supabase
    .from('periode_qurban')
    .select('id, tahun, nama_event')
    .eq('id_workspace', workspaceId)
    .eq('status', 'aktif')
    .maybeSingle()
})

// ─── Halaman ──────────────────────────────────────────────────────────────

export async function requireMember(): Promise<Access> {
  const sesi = await loadSesi()
  if (sesi.status === 'tamu') redirect('/login')
  if (!sesi.access) redirect('/waiting')
  return sesi.access
}

/** Halaman boleh dibuka bila izinnya "full" atau "visitor". */
export async function requirePageAccess(butuh: PermissionKey | 'super_admin'): Promise<Access> {
  const access = await requireMember()
  const boleh = butuh === 'super_admin' ? access.isSuperAdmin : access.permissions[butuh] !== 'none'
  if (!boleh) redirect(`/w/${access.workspace.slug}`)
  return access
}

// ─── Route handler ────────────────────────────────────────────────────────

const tolak = (error: string, status: number) => NextResponse.json({ error }, { status })

export const layananOffline = () => tolak(PESAN_LAYANAN_OFFLINE, 503)

/** Endpoint boleh dipakai bila izinnya "full"; "anggota" berarti cukup tergabung di workspace. */
export async function requireApiAccess(
  butuh: PermissionKey | 'super_admin' | 'anggota'
): Promise<{ access: Access; response?: undefined } | { access?: undefined; response: NextResponse }> {
  let sesi: Sesi
  try {
    sesi = await loadSesi()
  } catch (e) {
    if (e instanceof LayananOfflineError) return { response: layananOffline() }
    throw e
  }
  if (sesi.status === 'tamu') return { response: tolak('Unauthorized', 401) }
  if (sesi.status !== 'anggota') return { response: tolak('Anda belum tergabung di workspace', 403) }

  const { access } = sesi
  const boleh = butuh === 'anggota'
    || (butuh === 'super_admin' ? access.isSuperAdmin : access.permissions[butuh] === 'full')
  if (!boleh) return { response: tolak('Anda tidak punya akses untuk tindakan ini', 403) }
  return { access }
}

export async function parseBody<T extends z.ZodType>(
  request: Request, schema: T
): Promise<{ body: z.infer<T>; response?: undefined } | { body?: undefined; response: NextResponse }> {
  const hasil = schema.safeParse(await request.json().catch(() => null))
  if (hasil.success) return { body: hasil.data }
  return { response: tolak(pesanZod(hasil.error), 400) }
}

export function pesanZod(error: z.ZodError): string {
  const { path, message } = error.issues[0]
  return path.length ? `${path.join('.')}: ${message}` : `Data tidak valid: ${message}`
}

/** Pesan RAISE EXCEPTION buatan kita aman ditampilkan; pesan bawaan PostgreSQL (nama tabel, constraint) tidak. */
export function pesanDb({ code, message }: DbError, cadangan: string): string {
  return (code === 'P0001' || code === '23514') && !/violates|constraint/i.test(message) ? message : cadangan
}

/** Ubah error query menjadi respons: tanpa kode berarti DB tidak terjangkau. */
export function dbErrorResponse(error: DbError, pesan: string) {
  console.error('[db]', error.code, error.message)
  if (!error.code) return layananOffline()
  if (error.code === '42501') return tolak('Anda tidak punya akses untuk tindakan ini', 403)
  if (error.code === '23514') return tolak(`${pesan}: ${pesanDb(error, 'data tidak sesuai aturan')}`, 409)
  if (error.code === 'P0001') return tolak(pesanDb(error, pesan), 400)
  return tolak(pesan, 500)
}
