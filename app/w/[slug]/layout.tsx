import { redirect } from 'next/navigation'
import { requireMember } from '@/lib/access'
import Sidebar from '@/components/dashboard/Sidebar'
import { WorkspaceProvider } from '@/context/WorkspaceContext'

export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ slug: string }>
}) {
  const { slug: rawSlug } = await params
  const slug = decodeURIComponent(rawSlug)

  const { supabase, workspace, workspaceId, userId, namaUser, role, roleName: customRole, permissions } = await requireMember()

  if (decodeURIComponent(workspace.slug) !== slug) redirect(`/w/${workspace.slug}`)

  // Nama role untuk ditampilkan di sidebar badge
  // Prioritas: nama custom role → fallback label sesuai profile.role
  const roleName = customRole ?? (role === 'SUPER_ADMIN' ? 'Super Admin' : 'Belum ada role')

  // Hanya untuk lencana tahun di header HP; bila gagal, lencana tidak tampil
  const { data: periode } = await supabase
    .from('periode_qurban')
    .select('tahun')
    .eq('id_workspace', workspaceId)
    .eq('status', 'aktif')
    .maybeSingle()

  const contextValue = {
    workspaceId,
    slug:          workspace.slug,
    namaWorkspace: workspace.nama,
    userId,
    namaUser,
    role,
    roleName,
    permissions,
  }

  return (
    <WorkspaceProvider value={contextValue}>
      <div className="min-h-dvh lg:flex">
        <Sidebar periodeAktif={periode ? String(periode.tahun) : null} />
        <main className="min-w-0 flex-1">
          {/* Ruang bawah di HP supaya kartu terakhir tidak tertutup navigasi */}
          <div className="mx-auto w-full max-w-7xl px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-5 sm:px-6 lg:px-8 lg:pb-8 lg:pt-7">
            {children}
          </div>
        </main>
      </div>
    </WorkspaceProvider>
  )
}
