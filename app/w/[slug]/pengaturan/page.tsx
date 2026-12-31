import { dataOrThrow, requirePageAccess } from '@/lib/access'
import { bacaPaket, KOLOM_PENGATURAN } from '@/lib/daftar'
import { kodeTerpakai } from '@/lib/permintaanDb'
import PengaturanClient from './PengaturanClient'
import type { Kurir, PengaturanDaftar } from '@/types'

export default async function PengaturanPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const { tab } = await searchParams
  const { supabase, workspaceId, workspace } = await requirePageAccess('super_admin')

  const tabDaftar = tab === 'pendaftaran'
  const [rolesRes, kurirRes, daftarRes, terpakai, paket, pakaiRes] = await Promise.all([
    supabase
      .from('workspace_roles')
      .select('id, nama, permissions, is_super_admin, created_at')
      .eq('workspace_id', workspaceId)
      .order('created_at'),
    supabase
      .from('kurir')
      .select('id, nama, no_hp')
      .eq('id_workspace', workspaceId)
      .order('nama'),
    supabase
      .from('workspaces')
      .select(KOLOM_PENGATURAN)
      .eq('id', workspaceId)
      .single(),
    tabDaftar ? kodeTerpakai({ supabase, workspaceId }) : new Map(),
    tabDaftar ? bacaPaket({ supabase, workspaceId }) : [],
    // Satu contoh per paket sudah cukup untuk tahu paketnya terpakai (semua periode, seperti penjaga di database)
    tabDaftar ? supabase
      .from('paket_qurban')
      .select('id, hewan(id), pendaftaran_masuk(id)')
      .eq('id_workspace', workspaceId)
      .limit(1, { referencedTable: 'hewan' })
      .limit(1, { referencedTable: 'pendaftaran_masuk' }) : null,
  ])
  const paketTerpakai = (pakaiRes ? dataOrThrow(pakaiRes) ?? [] : []).filter((p) => p.hewan.length || p.pendaftaran_masuk.length).map((p) => p.id as string)

  return (
    <PengaturanClient
      tab={tab === 'role' || tab === 'kurir' || tab === 'pendaftaran' ? tab : 'info'}
      workspace={{ id: workspaceId, ...workspace }}
      pengaturanDaftar={dataOrThrow(daftarRes) as PengaturanDaftar}
      paket={paket}
      paketTerpakai={paketTerpakai}
      itemTerpakai={terpakai}
      roles={dataOrThrow(rolesRes) ?? []}
      kurirList={(dataOrThrow(kurirRes) as Kurir[]) ?? []}
    />
  )
}
