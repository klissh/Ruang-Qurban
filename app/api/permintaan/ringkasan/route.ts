import { NextResponse } from 'next/server'
import { dataOrThrow, layananOffline, requireApiAccess } from '@/lib/access'
import { bacaPaket } from '@/lib/daftar'
import { LayananOfflineError } from '@/lib/errors'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { susunRingkasan } from '@/lib/permintaan'
import { bacaPermintaan } from '@/lib/permintaanDb'
import type { ItemPermintaan } from '@/types'

// GET: kuota tiap bagian di seluruh sapi paket masjid dan antrean cadangannya. Boleh dibaca juga dalam mode lihat saja.
export async function GET() {
  const { access, response } = await requireApiAccess('anggota')
  if (response) return response
  if (access.permissions.data_hewan === 'none') return NextResponse.json({ error: 'Anda tidak punya akses untuk tindakan ini' }, { status: 403 })
  const { supabase, workspaceId } = access
  try {
    const periode = dataOrThrow(await supabase
      .from('periode_qurban').select('id').eq('id_workspace', workspaceId).eq('status', 'aktif').maybeSingle())
    if (!periode) return NextResponse.json({ error: 'Tidak ada periode aktif' }, { status: 409 })
    const [ws, hewan, jamaah, permintaan, paket] = await Promise.all([
      supabase.from('workspaces').select('katalog_permintaan').eq('id', workspaceId).single(),
      fetchAllRows((dari, sampai) => supabase
        .from('hewan').select('id, kode_resi, id_paket, status')
        .eq('id_workspace', workspaceId).eq('periode_id', periode.id).is('deleted_at', null).order('id').range(dari, sampai)),
      fetchAllRows((dari, sampai) => supabase
        .from('jamaah').select('id, id_hewan, nama_lengkap, kode_jamaah')
        .eq('id_workspace', workspaceId).eq('periode_id', periode.id).is('deleted_at', null).order('id').range(dari, sampai)),
      bacaPermintaan(access, periode.id),
      bacaPaket(access),
    ])
    return NextResponse.json(susunRingkasan({
      katalog: dataOrThrow(ws)!.katalog_permintaan as ItemPermintaan[],
      paket, hewan: dataOrThrow(hewan) ?? [], jamaah: dataOrThrow(jamaah) ?? [], permintaan,
    }))
  } catch (e) {
    if (e instanceof LayananOfflineError) return layananOffline()
    throw e
  }
}
