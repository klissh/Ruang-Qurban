import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createServiceClient } from '@/lib/supabase/server'
import { dbErrorResponse, layananOffline, parseBody, requireApiAccess } from '@/lib/access'
import { ambilRoleTujuan } from '@/lib/anggota'

const KOLOM = 'id, nama_lengkap, role, email, id_workspace, created_at'

// profiles.role tidak diterima dari client: diturunkan dari custom role yang dipilih
const schema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Format email tidak valid')),
  workspace_role_id: z.uuid('Role wajib dipilih'),
})

export async function POST(request: NextRequest) {
  const { access, response } = await requireApiAccess('manajemen_anggota')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, schema)
  if (invalid) return invalid
  const { email, workspace_role_id } = body

  const serviceClient = createServiceClient()

  const { role, response: roleDitolak } = await ambilRoleTujuan(serviceClient, access, workspace_role_id)
  if (roleDitolak) return roleDitolak

  // ── Langkah 1: Cari di tabel profiles dulu ───────────────────────────────
  const { data: ditemukan, error: cariErr } = await serviceClient
    .from('profiles')
    .select(KOLOM)
    .eq('email', email)
    .maybeSingle()
  if (cariErr) return dbErrorResponse(cariErr, 'Gagal mencari user')
  let targetProfile = ditemukan

  // ── Langkah 2: Jika tidak ada di profiles, cek di auth.users ─────────────
  // Ini terjadi jika user sudah daftar tapi profile creation gagal (callback error)
  if (!targetProfile) {
    // shortcut: hanya 1000 akun pertama yang dicari, ganti ke RPC bila jumlah user mendekati itu
    const { data: authUsers, error: authErr } = await serviceClient.auth.admin.listUsers({ page: 1, perPage: 1000 })
    if (authErr) return layananOffline()
    const authUser = authUsers.users.find((u) => u.email?.toLowerCase() === email)

    // Akun yang emailnya belum dikonfirmasi belum terbukti milik orang itu
    if (!authUser?.email_confirmed_at) {
      return NextResponse.json({
        error: 'User dengan email ini belum mendaftar atau belum mengonfirmasi email. Minta mereka daftar di /register/member terlebih dahulu.'
      }, { status: 404 })
    }

    const { data: createdProfile, error: createErr } = await serviceClient
      .from('profiles')
      .insert({
        id:           authUser.id,
        id_workspace: null,
        nama_lengkap: authUser.user_metadata?.nama_lengkap || email,
        role:         'PETUGAS_LAPANGAN',
        email,
      })
      .select(KOLOM)
      .single()

    if (createErr) return dbErrorResponse(createErr, 'Gagal membuat profil untuk user ini')
    targetProfile = createdProfile
  }

  // ── Langkah 3 & 4: Assign, hanya bila belum tergabung di workspace mana pun ──
  const { data: profile, error: updateError } = await serviceClient
    .from('profiles')
    .update({ id_workspace: access.workspaceId, role, workspace_role_id })
    .eq('id', targetProfile.id)
    .is('id_workspace', null)
    .select(`${KOLOM}, workspace_role_id`)
    .maybeSingle()

  if (updateError) return dbErrorResponse(updateError, 'Gagal menambahkan anggota')
  if (!profile) return NextResponse.json({ error: 'User ini sudah tergabung di sebuah workspace.' }, { status: 409 })

  return NextResponse.json({ profile })
}
