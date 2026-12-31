import { dataOrThrow, getCachedActivePeriode, requirePageAccess } from '@/lib/access'
import { bacaPaket } from '@/lib/daftar'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { hitungKantong } from '@/lib/lapangan'
import type { MetodeAmbil } from '@/types'
import TanpaPeriode from '@/components/ui/TanpaPeriode'
import StatusClient from './StatusClient'

export default async function StatusPage() {
  const access = await requirePageAccess('status')
  const { supabase, workspaceId, workspace, isSuperAdmin } = access

  const periodeAktif = dataOrThrow(await getCachedActivePeriode(workspaceId))

  if (!periodeAktif) return <TanpaPeriode judul="Progres Sembelih" slug={workspace.slug} bisaBuat={isSuperAdmin} />

  const [paket, hewanRes, kantongRes] = await Promise.all([
    bacaPaket(access),
    fetchAllRows((dari, sampai) => supabase
      .from('hewan')
      .select('id, kode_resi, jenis_hewan, id_paket, status, url_dokumentasi, bagian_terverifikasi, dipanggil_pada, sumber_hewan, status_penerimaan, nama_pengirim, no_hp_pengirim, ciri_fisik, nametag_terpasang, waktu_tiba, diterima_oleh')
      .eq('id_workspace', workspaceId)
      .eq('periode_id', periodeAktif.id)
      .is('deleted_at', null)
      .order('jenis_hewan')
      .order('kode_resi')
      .range(dari, sampai)),
    // Hanya hewan yang sedang di Packing, untuk angka kantong di kartunya
    fetchAllRows((dari, sampai) => supabase
      .from('jamaah')
      .select('id_hewan, metode_ambil, sudah_dipacking, hewan!inner(status)')
      .eq('id_workspace', workspaceId)
      .eq('periode_id', periodeAktif.id)
      .is('deleted_at', null)
      .eq('hewan.status', 'PACKING')
      .order('id')
      .range(dari, sampai)),
  ])
  const perHewan = new Map<string, { metode_ambil: MetodeAmbil; sudah_dipacking: boolean }[]>()
  for (const j of dataOrThrow(kantongRes) ?? []) perHewan.set(j.id_hewan, [...(perHewan.get(j.id_hewan) ?? []), j])
  const kantong = Object.fromEntries([...perHewan].map(([id, jamaah]) => [id, hitungKantong(jamaah)]))

  return <StatusClient paket={paket} hewanList={dataOrThrow(hewanRes) ?? []} kantong={kantong} />
}
