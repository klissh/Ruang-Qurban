import { notFound } from 'next/navigation'
import { dataOrThrow, requirePageAccess } from '@/lib/access'
import ArsipDetailClient from './ArsipDetailClient'
import type { Periode } from '@/types'

interface Props {
  params: Promise<{ slug: string; tahun: string }>
}

export default async function ArsipDetailPage({ params }: Props) {
  const { tahun: tahunStr } = await params
  const tahun = parseInt(tahunStr, 10)
  if (isNaN(tahun)) notFound()

  const { supabase, workspaceId, workspace, role } = await requirePageAccess('arsip')

  const periodeData = dataOrThrow(await supabase
    .from('periode_qurban')
    .select('*')
    .eq('id_workspace', workspaceId)
    .eq('tahun', tahun)
    .maybeSingle())

  if (!periodeData) notFound()

  const periode = periodeData as Periode

  // Cek apakah ada periode aktif lain (untuk tombol "Buka Kembali")
  const aktifLain = dataOrThrow(await supabase
    .from('periode_qurban')
    .select('id')
    .eq('id_workspace', workspaceId)
    .eq('status', 'aktif')
    .neq('id', periode.id)
    .maybeSingle())

  const adaPeriodeAktifLain = !!aktifLain

  // Query hewan & jamaah untuk periode ini (read-only view)
  const [hewanRes, jamaahRes] = await Promise.all([
    supabase
    .from('hewan')
    .select('*')
    .eq('id_workspace', workspaceId)
    .eq('periode_id', periode.id)
    .is('deleted_at', null)
    .order('jenis_hewan')
    .order('kode_resi'),
    supabase
    .from('jamaah')
    .select('*')
    .eq('id_workspace', workspaceId)
    .eq('periode_id', periode.id)
    .is('deleted_at', null)
    .order('created_at'),
  ])

  return (
    <ArsipDetailClient
      periode={periode}
      hewanList={dataOrThrow(hewanRes) ?? []}
      jamaahList={dataOrThrow(jamaahRes) ?? []}
      userRole={role}
      adaPeriodeAktifLain={adaPeriodeAktifLain}
      slug={workspace.slug}
    />
  )
}
