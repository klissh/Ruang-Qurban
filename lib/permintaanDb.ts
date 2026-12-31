import 'server-only'
import { type Access, dataOrThrow, dbErrorResponse } from '@/lib/access'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { chipPanitia, jenisHewan, permintaanPerJamaah } from '@/lib/permintaan'
import type { AturanPermintaan, HewanStation, JenisHewan, Permintaan, PermintaanTampil } from '@/types'
import { NextResponse } from 'next/server'

type Basis = Pick<Access, 'supabase' | 'workspaceId'>

/** Kolom workspaces untuk tipe AturanPermintaan. */
export const KOLOM_ATURAN_PERMINTAAN = 'permintaan_aktif, maks_permintaan_sapi, maks_permintaan_kambing, katalog_permintaan'
export const KOLOM_PERMINTAAN = 'id, id_hewan, id_jamaah, kode_item, label_item, status, id_hewan_sumber, urutan_antrean'

/** Semua permintaan yang berlaku di satu periode, urut antrean. */
export async function bacaPermintaan({ supabase, workspaceId }: Basis, periodeId: string): Promise<Permintaan[]> {
  return (dataOrThrow(await fetchAllRows((dari, sampai) => supabase
    .from('permintaan_bagian')
    .select(KOLOM_PERMINTAAN)
    .eq('id_workspace', workspaceId)
    .eq('periode_id', periodeId)
    .neq('status', 'DIBATALKAN')
    .order('urutan_antrean')
    .range(dari, sampai))) ?? []) as Permintaan[]
}

/** Kode item yang masih diminta di periode aktif beserta jenis hewan pemintanya: milik jamaah, atau di pendaftaran yang menunggu persetujuan. */
export async function kodeTerpakai({ supabase, workspaceId }: Basis): Promise<Map<string, Set<JenisHewan>>> {
  const periode = dataOrThrow(await supabase
    .from('periode_qurban').select('id').eq('id_workspace', workspaceId).eq('status', 'aktif').maybeSingle())
  const terpakai = new Map<string, Set<JenisHewan>>()
  if (!periode) return terpakai
  const [dipakai, menunggu, kambing] = await Promise.all([
    fetchAllRows((dari, sampai) => supabase.from('permintaan_bagian').select('kode_item, id_hewan')
      .eq('id_workspace', workspaceId).eq('periode_id', periode.id).neq('status', 'DIBATALKAN').order('urutan_antrean').order('id').range(dari, sampai)),
    fetchAllRows((dari, sampai) => supabase.from('pendaftaran_masuk').select('jenis_pilihan, daftar_pengqurban')
      .eq('id_workspace', workspaceId).eq('periode_id', periode.id).eq('status', 'MENUNGGU').order('id').range(dari, sampai)),
    fetchAllRows((dari, sampai) => supabase.from('hewan').select('id')
      .eq('id_workspace', workspaceId).eq('periode_id', periode.id).eq('jenis_hewan', 'KAMBING').order('id').range(dari, sampai)),
  ])
  const catat = (kode: string, jenis: JenisHewan) => terpakai.set(kode, (terpakai.get(kode) ?? new Set()).add(jenis))
  const idKambing = new Set((dataOrThrow(kambing) ?? []).map((h) => h.id))
  for (const p of dataOrThrow(dipakai) ?? []) catat(p.kode_item, idKambing.has(p.id_hewan) ? 'KAMBING' : 'SAPI')
  for (const d of dataOrThrow(menunggu) ?? [])
    for (const p of d.daftar_pengqurban as { permintaan_kode?: string[] }[]) p.permintaan_kode?.forEach((k) => catat(k, jenisHewan(d.jenis_pilihan)))
  return terpakai
}

/** Permintaan siap tampil untuk seluruh jamaah satu periode, termasuk kode sapi asal bagiannya. */
export async function permintaanPeriode(basis: Basis, periodeId: string): Promise<Map<string, PermintaanTampil[]>> {
  const [daftar, hewan] = await Promise.all([
    bacaPermintaan(basis, periodeId),
    fetchAllRows((dari, sampai) => basis.supabase
      .from('hewan').select('id, kode_resi')
      .eq('id_workspace', basis.workspaceId).eq('periode_id', periodeId).is('deleted_at', null).order('id').range(dari, sampai)),
  ])
  return permintaanPerJamaah(daftar, new Map((dataOrThrow(hewan) ?? []).map((h) => [h.id, h.kode_resi])))
}

/** Permintaan jamaah satu hewan dan bagian hewan itu yang dititipkan ke sapi lain. Tanpa nomor antrean: itu perlu data seluruh periode. */
export async function permintaanHewan({ supabase, workspaceId }: Basis, idHewan: string): Promise<{ per: Map<string, PermintaanTampil[]>; titipan: NonNullable<HewanStation['titipan']> }> {
  const cari = (kolom: 'id_hewan' | 'id_hewan_sumber') => supabase
    .from('permintaan_bagian').select(KOLOM_PERMINTAAN)
    .eq('id_workspace', workspaceId).eq(kolom, idHewan).neq('status', 'DIBATALKAN').order('urutan_antrean')
  const [milik, keluar] = await Promise.all([cari('id_hewan'), cari('id_hewan_sumber')])
  const sendiri = (dataOrThrow(milik) ?? []) as Permintaan[]
  const lain = ((dataOrThrow(keluar) ?? []) as Permintaan[]).filter((p) => p.id_hewan !== idHewan)
  const idKode = [...new Set([...sendiri.flatMap((p) => p.id_hewan_sumber ?? []), ...lain.map((p) => p.id_hewan)])]
  const [hewan, jamaah] = await Promise.all([
    idKode.length ? supabase.from('hewan').select('id, kode_resi').in('id', idKode) : { data: [], error: null },
    lain.length ? supabase.from('jamaah').select('id, nama_lengkap').in('id', lain.map((p) => p.id_jamaah)) : { data: [], error: null },
  ])
  const kode = new Map((dataOrThrow(hewan) ?? []).map((h) => [h.id as string, h.kode_resi as string]))
  const nama = new Map((dataOrThrow(jamaah) ?? []).map((j) => [j.id as string, j.nama_lengkap as string]))
  const per = permintaanPerJamaah(sendiri, kode)
  for (const p of per.values()) for (const t of p) t.nomor = null
  return { per, titipan: lain.map((p) => ({ id: p.id, label_item: p.label_item, nama: nama.get(p.id_jamaah) ?? '-', kode_resi: kode.get(p.id_hewan) ?? '-' })) }
}

/** Panitia tidak dibatasi jumlahnya, tetapi pilihannya tetap harus dari katalog. null = sah. */
export async function tolakKodePanitia({ supabase, workspaceId }: Basis, jenis: JenisHewan, kode: string[], dimiliki: string[] = []) {
  if (kode.every((k) => dimiliki.includes(k))) return null
  const { data, error } = await supabase.from('workspaces').select(KOLOM_ATURAN_PERMINTAAN).eq('id', workspaceId).single()
  if (error) return dbErrorResponse(error, 'Gagal membaca katalog permintaan')
  const aturan = data as AturanPermintaan
  const chip = chipPanitia(aturan, jenis, dimiliki)
  if (kode.every((k) => chip.some((i) => i.kode === k))) return null
  return NextResponse.json({ error: aturan.permintaan_aktif ? 'Permintaan tidak ada di katalog untuk hewan ini' : 'Permintaan khusus sedang dimatikan di Pengaturan' }, { status: 400 })
}

/** Simpan permintaan jamaah yang baru saja disimpan. `kosongkan`: daftar kosong berarti hapus semuanya (mode edit). */
export async function aturPermintaan({ supabase }: Basis, daftar: [string, string[] | undefined][], kosongkan = false) {
  // Berurutan: urutan antreannya mengikuti urutan nama
  for (const [p_id_jamaah, p_kode] of daftar) {
    if (!p_kode || (!p_kode.length && !kosongkan)) continue
    const { error } = await supabase.rpc('atur_permintaan_jamaah', { p_id_jamaah, p_kode })
    if (error) return dbErrorResponse(error, 'Data jamaah tersimpan, tetapi permintaannya gagal disimpan')
  }
  return null
}
