import { dataOrThrow, requirePageAccess } from '@/lib/access'
import LogClient, { type LogRow } from './LogClient'

// shortcut: hanya 500 aktivitas terakhir yang bisa dicari, pindahkan pencarian ke server bila satu periode melewatinya
const BATAS = 500

export default async function LogPage() {
  const { supabase, workspaceId } = await requirePageAccess('log')

  const logs = dataOrThrow(await supabase
    .from('status_log')
    .select('id, nama_user, status_lama, status_baru, created_at, hewan!inner(kode_resi, jenis_hewan)')
    .eq('hewan.id_workspace', workspaceId)
    .order('created_at', { ascending: false })
    .limit(BATAS))

  return <LogClient logs={(logs ?? []) as unknown as LogRow[]} />
}
