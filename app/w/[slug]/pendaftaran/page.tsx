import { redirect } from 'next/navigation'
import { dataOrThrow, getCachedActivePeriode, requirePageAccess } from '@/lib/access'
import { KOLOM_PENDAFTARAN } from '@/lib/daftar'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { FASE_SEMBELIH } from '@/lib/lapangan'
import { getMaxJamaah } from '@/lib/utils'
import TanpaPeriode from '@/components/ui/TanpaPeriode'
import type { PendaftaranMasuk, PengaturanDaftar } from '@/types'
import PendaftaranClient from './PendaftaranClient'

export default async function PendaftaranPage() {
  const { supabase, workspace, workspaceId, permissions, isSuperAdmin } = await requirePageAccess('data_hewan')
  // Berisi data pribadi dan pembayaran yang belum diperiksa: mode lihat saja tidak cukup
  if (permissions.data_hewan !== 'full') redirect(`/w/${workspace.slug}`)

  const periode = dataOrThrow(await getCachedActivePeriode(workspaceId))
  if (!periode) return <TanpaPeriode judul="Pendaftaran Masuk" slug={workspace.slug} bisaBuat={isSuperAdmin} />

  const [antreanRes, hewanRes, jamaahRes, daftarRes] = await Promise.all([
    fetchAllRows((dari, sampai) => supabase
      .from('pendaftaran_masuk')
      .select(KOLOM_PENDAFTARAN)
      .eq('id_workspace', workspaceId)
      .eq('periode_id', periode.id)
      .eq('status', 'MENUNGGU')
      .order('created_at')
      .order('id')
      .range(dari, sampai)),
    // Hanya hewan yang belum masuk proses sembelih yang boleh menerima jamaah baru
    fetchAllRows((dari, sampai) => supabase
      .from('hewan')
      .select('id, kode_resi, jenis_hewan')
      .eq('id_workspace', workspaceId)
      .eq('periode_id', periode.id)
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
      .select('pendaftaran_dibuka, harga_sapi_a, harga_sapi_b, harga_kambing, info_rekening, catatan_pendaftaran')
      .eq('id', workspaceId)
      .single(),
  ])
  const terisi = new Map<string, number>()
  for (const { id_hewan } of dataOrThrow(jamaahRes) ?? []) terisi.set(id_hewan, (terisi.get(id_hewan) ?? 0) + 1)
  const slotHewan = (dataOrThrow(hewanRes) ?? [])
    .map((h) => ({ id: h.id as string, kode_resi: h.kode_resi as string, terisi: terisi.get(h.id) ?? 0, maks: getMaxJamaah(h.jenis_hewan) }))
    .filter((h) => h.terisi < h.maks)

  return (
    <PendaftaranClient
      menunggu={(dataOrThrow(antreanRes) ?? []) as PendaftaranMasuk[]}
      slotHewan={slotHewan}
      pengaturan={dataOrThrow(daftarRes) as PengaturanDaftar}
      isSuperAdmin={isSuperAdmin}
    />
  )
}
