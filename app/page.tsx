import { redirect } from 'next/navigation'
import { loadSesi } from '@/lib/access'

export default async function RootPage() {
  const { status, access } = await loadSesi()

  if (status === 'tamu') redirect('/tracking')
  if (status !== 'anggota') redirect('/waiting')
  redirect(`/w/${access.workspace.slug}`)
}
