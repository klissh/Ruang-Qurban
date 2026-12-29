import { redirect } from 'next/navigation'
import { requireMember } from '@/lib/access'
import { halamanAwal } from '@/lib/permissions'

export default async function WorkspaceRootPage() {
  const { workspace, permissions } = await requireMember()

  const awal = halamanAwal(permissions)
  if (awal) redirect(`/w/${workspace.slug}/${awal}`)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '60vh', gap: 12, textAlign: 'center', padding: 24 }}>
      <p style={{ fontSize: 18, fontWeight: 700, color: 'rgba(255,255,255,0.75)', margin: 0 }}>Belum Punya Akses</p>
      <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.45)', margin: 0 }}>Minta Super Admin {workspace.nama} memberi Anda role.</p>
    </div>
  )
}
