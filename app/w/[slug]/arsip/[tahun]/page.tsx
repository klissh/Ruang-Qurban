import { notFound } from 'next/navigation'
import { dataOrThrow, getCachedActivePeriode, requirePageAccess } from '@/lib/access'
import { bacaPaket } from '@/lib/daftar'
import { fetchAllRows } from '@/lib/fetchAllRows'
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

  const [periodeRes, aktifRes] = await Promise.all([
    supabase
      .from('periode_qurban')
      .select('id, tahun, nama_event, status, diarsipkan_pada')
      .eq('id_workspace', workspaceId)
      .eq('tahun', tahun)
      .maybeSingle(),
    getCachedActivePeriode(workspaceId),
  ])
  const periodeData = dataOrThrow(periodeRes)

  if (!periodeData) notFound()

  const periode = periodeData as Periode

  // Cek apakah ada periode aktif lain (untuk tombol "Buka Kembali")
  const aktif = dataOrThrow(aktifRes)
  const adaPeriodeAktifLain = !!aktif && aktif.id !== periode.id

  // Query hewan & jamaah untuk periode ini (read-only view)
  const [paket, hewanRes, jamaahRes] = await Promise.all([
    bacaPaket({ supabase, workspaceId }),
    fetchAllRows((dari, sampai) => supabase
      .from('hewan')
      .select('id, kode_resi, kode_publik, jenis_hewan, id_paket, status')
      .eq('id_workspace', workspaceId)
      .eq('periode_id', periode.id)
      .is('deleted_at', null)
      .order('jenis_hewan')
      .order('kode_resi')
      .range(dari, sampai)),
    fetchAllRows((dari, sampai) => supabase
      .from('jamaah')
      .select('id, id_hewan, nama_lengkap, atas_nama, no_hp, alamat_lengkap, kode_jamaah, metode_ambil, catatan_khusus')
      .eq('id_workspace', workspaceId)
      .eq('periode_id', periode.id)
      .is('deleted_at', null)
      .order('kode_jamaah')
      .order('id')
      .range(dari, sampai)),
  ])

  return (
    <ArsipDetailClient
      periode={periode}
      paket={paket}
      hewanList={dataOrThrow(hewanRes) ?? []}
      jamaahList={dataOrThrow(jamaahRes) ?? []}
      userRole={role}
      adaPeriodeAktifLain={adaPeriodeAktifLain}
      slug={workspace.slug}
    />
  )
}
