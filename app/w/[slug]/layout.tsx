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

  const { workspace, workspaceId, userId, namaUser, role, roleName: customRole, permissions } = await requireMember()

  if (decodeURIComponent(workspace.slug) !== slug) redirect(`/w/${workspace.slug}`)

  // Nama role untuk ditampilkan di sidebar badge
  // Prioritas: nama custom role → fallback label sesuai profile.role
  const roleName = customRole ?? (role === 'SUPER_ADMIN' ? 'Super Admin' : 'Belum ada role')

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
      <div
        className="flex h-screen overflow-hidden"
        style={{
          background: 'linear-gradient(145deg, #030d07 0%, #091a0f 52%, #060e1a 100%)',
          fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
          color: 'rgba(255,255,255,0.9)',
        }}
      >
        <div className="pointer-events-none fixed" style={{ top:'-20%', left:'-15%', width:900, height:900, zIndex:0, background:'radial-gradient(circle, rgba(16,185,129,0.1) 0%, transparent 62%)' }} />
        <div className="pointer-events-none fixed" style={{ bottom:'-25%', right:'-10%', width:1000, height:1000, zIndex:0, background:'radial-gradient(circle, rgba(5,150,105,0.07) 0%, transparent 62%)' }} />

        <Sidebar
          role={role}
          roleName={roleName}
          namaUser={namaUser}
          namaWorkspace={workspace.nama}
          slug={workspace.slug}
          permissions={permissions}
        />

        <main className="flex-1 overflow-y-auto relative z-10">
          {children}
        </main>
      </div>
    </WorkspaceProvider>
  )
}
