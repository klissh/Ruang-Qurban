import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { getCachedActivePeriode, requireMember } from '@/lib/access'
import BannerDemo from '@/components/dashboard/BannerDemo'
import Sidebar from '@/components/dashboard/Sidebar'
import { WorkspaceProvider } from '@/context/WorkspaceContext'

/** Jumlah pendaftaran yang belum diproses. Dialirkan menyusul, jadi halaman tidak menunggunya. */
async function LencanaMenunggu({ workspaceId }: { workspaceId: string }) {
  const { supabase } = await requireMember()
  const { data: periode } = await getCachedActivePeriode(workspaceId)
  if (!periode) return null
  const { count } = await supabase
    .from('pendaftaran_masuk')
    .select('id', { count: 'exact', head: true })
    .eq('id_workspace', workspaceId)
    .eq('periode_id', periode.id)
    .eq('status', 'MENUNGGU')
  if (!count) return null
  return (
    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-(--gagal-solid) px-1.5 text-[11px] font-bold text-white">
      {count > 99 ? '99+' : count}<span className="sr-only"> pendaftaran menunggu</span>
    </span>
  )
}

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

  // Hanya untuk lencana tahun di header HP; bila gagal, lencana tidak tampil
  const { data: periode } = await getCachedActivePeriode(workspaceId)

  const contextValue = {
    workspaceId,
    slug:          workspace.slug,
    namaWorkspace: workspace.nama,
    userId,
    namaUser,
    role,
    roleName,
    permissions,
    isDemo:        workspace.is_demo,
  }

  return (
    <WorkspaceProvider value={contextValue}>
      {workspace.is_demo && <BannerDemo />}
      <div className="min-h-dvh lg:flex">
        <Sidebar
          periodeAktif={periode ? String(periode.tahun) : null}
          lencanaPendaftaran={(permissions.data_hewan === 'full' || workspace.is_demo) && <Suspense fallback={null}><LencanaMenunggu workspaceId={workspaceId} /></Suspense>}
        />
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
