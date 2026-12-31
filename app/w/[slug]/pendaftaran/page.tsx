import { redirect } from 'next/navigation'
import { dataOrThrow, getCachedActivePeriode, requirePageAccess } from '@/lib/access'
import { bacaPaket, bolehLihatPendaftaran, KOLOM_PENDAFTARAN, KOLOM_PENGATURAN } from '@/lib/daftar'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { FASE_SEMBELIH } from '@/lib/lapangan'
import { getMaxJamaah } from '@/lib/utils'
import TanpaPeriode from '@/components/ui/TanpaPeriode'
import type { PendaftaranMasuk, PengaturanDaftar } from '@/types'
import PendaftaranClient from './PendaftaranClient'

export default async function PendaftaranPage() {
  const access = await requirePageAccess('data_hewan')
  const { supabase, workspace, workspaceId, isSuperAdmin } = access
  if (!bolehLihatPendaftaran(access)) redirect(`/w/${workspace.slug}`)

  const periode = dataOrThrow(await getCachedActivePeriode(workspaceId))
  if (!periode) return <TanpaPeriode judul="Pendaftaran Masuk" slug={workspace.slug} bisaBuat={isSuperAdmin} />

  const [paket, antreanRes, hewanRes, jamaahRes, daftarRes] = await Promise.all([
    bacaPaket(access),
    fetchAllRows((dari, sampai) => supabase
      .from('pendaftaran_masuk')
      .select(KOLOM_PENDAFTARAN)
      .eq('id_workspace', workspaceId)
      .eq('periode_id', periode.id)
      .eq('status', 'MENUNGGU')
      .order('created_at')
      .order('id')
      .range(dari, sampai)),
    // Hanya sapi yang belum masuk proses sembelih yang boleh menerima rombongan baru
    fetchAllRows((dari, sampai) => supabase
      .from('hewan')
      .select('id, kode_resi, id_paket')
      .eq('id_workspace', workspaceId)
      .eq('periode_id', periode.id)
      .eq('jenis_hewan', 'SAPI')
      .in('status', FASE_SEMBELIH[0].status)
      .is('deleted_at', null)
      .order('kode_resi')
      .order('id')
      .range(dari, sampai)),
    fetchAllRows((dari, sampai) => supabase
      .from('jamaah')
      .select('id_hewan')
      .eq('id_workspace', workspaceId)
      .eq('periode_id', periode.id)
      .is('deleted_at', null)
      .order('id')
      .range(dari, sampai)),
    supabase
      .from('workspaces')
      .select(KOLOM_PENGATURAN)
      .eq('id', workspaceId)
      .single(),
  ])
  const terisi = new Map<string, number>()
  for (const { id_hewan } of dataOrThrow(jamaahRes) ?? []) terisi.set(id_hewan, (terisi.get(id_hewan) ?? 0) + 1)
  const slotHewan = (dataOrThrow(hewanRes) ?? [])
    .map((h) => ({ id: h.id as string, kode_resi: h.kode_resi as string, id_paket: h.id_paket as string, sisa: getMaxJamaah('SAPI') - (terisi.get(h.id) ?? 0) }))
    .filter((h) => h.sisa > 0)

  return (
    <PendaftaranClient
      paket={paket}
      menunggu={(dataOrThrow(antreanRes) ?? []) as PendaftaranMasuk[]}
      slotHewan={slotHewan}
      pengaturan={dataOrThrow(daftarRes) as PengaturanDaftar}
      isSuperAdmin={isSuperAdmin}
    />
  )
}
