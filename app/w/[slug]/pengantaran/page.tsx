import { dataOrThrow, requirePageAccess } from '@/lib/access'
import PengantaranClient from './PengantaranClient'
import type { StatusAntar, JenisHewan, Kurir } from '@/types'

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
  id_hewan: string | null
  hewan: { id: string; kode_resi: string; jenis_hewan: JenisHewan; status: string } | { id: string; kode_resi: string; jenis_hewan: JenisHewan; status: string }[] | null
}

function NoPeriodeState() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '60vh', gap: 12, textAlign: 'center', padding: 24 }}>
      <p style={{ fontSize: 18, fontWeight: 700, color: 'rgba(255,255,255,0.6)', margin: 0 }}>Tidak Ada Periode Aktif</p>
      <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.28)', margin: 0 }}>Data akan muncul setelah periode aktif tersedia.</p>
    </div>
  )
}

export default async function PengantaranPage() {
  const { supabase, workspaceId, isSuperAdmin } = await requirePageAccess('pengantaran')

  const periodeAktif = dataOrThrow(await supabase
    .from('periode_qurban')
    .select('id')
    .eq('id_workspace', workspaceId)
    .eq('status', 'aktif')
    .maybeSingle())

  if (!periodeAktif) return <NoPeriodeState />

  const [jamaahRes, kurirRes] = await Promise.all([
    supabase
      .from('jamaah')
      .select(`
        id, nama_lengkap, atas_nama, no_hp, alamat_lengkap,
        kode_jamaah, status_antar, waktu_antar, diantar_oleh, keterangan_gagal,
        id_hewan, hewan!inner ( id, kode_resi, jenis_hewan, status )
      `)
      .eq('id_workspace', workspaceId)
      .eq('periode_id', periodeAktif.id)
      .is('deleted_at', null)
      .eq('hewan.status', 'SELESAI')
      .order('kode_jamaah'),
    supabase
      .from('kurir')
      .select('id, nama, no_hp, created_at, updated_at')
      .eq('id_workspace', workspaceId)
      .order('nama'),
  ])

  return (
    <PengantaranClient
      jamaahList={(dataOrThrow(jamaahRes) as unknown as JamaahRow[]) ?? []}
      kurirList={(dataOrThrow(kurirRes) as Kurir[]) ?? []}
      isSuperAdmin={isSuperAdmin}
    />
  )
}
