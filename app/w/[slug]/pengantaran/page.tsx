import { dataOrThrow, getCachedActivePeriode, requirePageAccess } from '@/lib/access'
import { bacaPaket } from '@/lib/daftar'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { permintaanPeriode } from '@/lib/permintaanDb'
import TanpaPeriode from '@/components/ui/TanpaPeriode'
import PengantaranClient from './PengantaranClient'
import type { StatusAntar, JenisHewan, Kurir, MetodeAmbil, PermintaanTampil } from '@/types'

interface JamaahRow {
  id: string
  nama_lengkap: string
  atas_nama: string | null
  no_hp: string | null
  alamat_lengkap: string | null
  kode_jamaah: string | null
  status_antar: StatusAntar
  waktu_antar: string | null
  diantar_oleh: string | null
  keterangan_gagal: string | null
  metode_ambil: MetodeAmbil
  catatan_khusus: string | null
  permintaan?: PermintaanTampil[]
  id_hewan: string | null
  hewan: { id: string; kode_resi: string; jenis_hewan: JenisHewan; id_paket: string; status: string } | null
}

export default async function PengantaranPage() {
  const access = await requirePageAccess('pengantaran')
  const { supabase, workspaceId, workspace, isSuperAdmin } = access

  const periodeAktif = dataOrThrow(await getCachedActivePeriode(workspaceId))

  if (!periodeAktif) return <TanpaPeriode judul="Pengantaran" slug={workspace.slug} bisaBuat={isSuperAdmin} />

  const paketJanji = bacaPaket(access)
  const [paket, jamaahRes, kurirRes, permintaan] = await Promise.all([
    paketJanji,
    fetchAllRows((dari, sampai) => supabase
      .from('jamaah')
      .select(`
        id, nama_lengkap, atas_nama, no_hp, alamat_lengkap,
        kode_jamaah, status_antar, waktu_antar, diantar_oleh, keterangan_gagal, metode_ambil, catatan_khusus,
        id_hewan, hewan!inner ( id, kode_resi, jenis_hewan, id_paket, status )
      `)
      .eq('id_workspace', workspaceId)
      .eq('periode_id', periodeAktif.id)
      .is('deleted_at', null)
      .eq('hewan.status', 'SELESAI')
      .order('kode_jamaah')
      .order('id')
      .range(dari, sampai)),
    supabase
      .from('kurir')
      .select('id, nama, no_hp')
      .eq('id_workspace', workspaceId)
      .order('nama'),
    permintaanPeriode(access, periodeAktif.id, paketJanji),
  ])

  return (
    <PengantaranClient
      paket={paket}
      jamaahList={((dataOrThrow(jamaahRes) as unknown as JamaahRow[]) ?? []).map((j) => ({ ...j, permintaan: permintaan.get(j.id) }))}
      kurirList={(dataOrThrow(kurirRes) as Kurir[]) ?? []}
      isSuperAdmin={isSuperAdmin}
    />
  )
}
