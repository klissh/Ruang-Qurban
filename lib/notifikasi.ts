import 'server-only'
import { type Access, dataOrThrow } from '@/lib/access'
import { buildPesanDisembelih, buildPesanDisetujui, buildPesanSelesai, kirimSemua } from '@/lib/fonnte'
import { hitungBayar } from '@/lib/rekap'
import { createServiceClient } from '@/lib/supabase/server'
import type { HasilWa, KirimUlangWa } from '@/types'

const KOSONG: HasilWa = { terkirim: 0, gagal: 0, dilewati: 0, daftar_gagal: [] }
const alamat = (origin: string) => process.env.NEXT_PUBLIC_BASE_URL ?? origin

/** Kabari jamaah satu hewan tentang tahap barunya. `idJamaah` hanya diisi saat mengirim ulang ke yang gagal. */
export async function kabariStatus(
  { supabase, workspaceId, workspace }: Access,
  hewan: { id: string; kode_resi: string; kode_publik: string; url_dokumentasi: string | null },
  status: Extract<KirimUlangWa, { jenis: 'STATUS' }>['status'], origin: string, idJamaah?: string[],
): Promise<HasilWa> {
  let cari = supabase.from('jamaah').select('id, nama_lengkap, no_hp')
    .eq('id_hewan', hewan.id).eq('id_workspace', workspaceId).is('deleted_at', null)
  if (idJamaah) cari = cari.in('id', idJamaah)
  const jamaah = dataOrThrow(await cari) ?? []
  if (!jamaah.length) return KOSONG
  // Kode sapi patungan milik keluarga pertama, jadi tiap keluarga dikirimi kodenya sendiri. Pencarian kode gagal
  // berarti tidak mengirim, supaya kode keluarga lain tidak pernah terkirim.
  // Service role: petugas status tidak berizin membaca pendaftaran
  const daftar = dataOrThrow(await createServiceClient().from('pendaftaran_masuk')
    .select('kode_pendaftaran, id_jamaah_hasil_list').eq('id_workspace', workspaceId).overlaps('id_jamaah_hasil_list', jamaah.map((j) => j.id))) ?? []
  return kirimSemua(jamaah.map((j) => {
    const isi = {
      namaJamaah: j.nama_lengkap, kodeResi: hewan.kode_resi, namaWorkspace: workspace.nama, baseUrl: alamat(origin),
      kodePublik: daftar.find((d) => d.id_jamaah_hasil_list.includes(j.id))?.kode_pendaftaran ?? hewan.kode_publik,
    }
    return {
      id: j.id, nama: j.nama_lengkap, no_hp: j.no_hp,
      pesan: status === 'SEDANG_DISEMBELIH' ? buildPesanDisembelih(isi) : buildPesanSelesai({ ...isi, adaDokumentasi: !!hewan.url_dokumentasi }),
    }
  }), workspace.is_demo)
}

/** Konfirmasi ke pendaftar bahwa pendaftarannya disetujui, dibaca dari data yang tersimpan. null = bukan pendaftaran yang disetujui. */
export async function kabariDisetujui({ supabase, workspaceId, workspace }: Access, id: string, origin: string): Promise<HasilWa | null> {
  const d = dataOrThrow(await supabase.from('pendaftaran_masuk').select('nama_lengkap, no_hp, kode_pendaftaran, id_jamaah_hasil_list')
    .eq('id', id).eq('id_workspace', workspaceId).eq('status', 'DISETUJUI').maybeSingle())
  if (!d) return null
  const jamaah = dataOrThrow(await supabase.from('jamaah').select('nama_lengkap, kode_jamaah, id_hewan, nominal_tagihan, nominal_terbayar, status_bayar')
    .in('id', d.id_jamaah_hasil_list).eq('id_workspace', workspaceId).is('deleted_at', null).order('kode_jamaah')) ?? []
  if (!jamaah.length) return null
  const hewan = dataOrThrow(await supabase.from('hewan').select('id, kode_resi').in('id', [...new Set(jamaah.flatMap((j) => j.id_hewan ?? []))])) ?? []
  const { terbayar, tagihan } = hitungBayar(jamaah)
  return kirimSemua([{
    id, nama: d.nama_lengkap, no_hp: d.no_hp,
    pesan: buildPesanDisetujui({
      namaPendaftar: d.nama_lengkap, kode: d.kode_pendaftaran, namaWorkspace: workspace.nama, baseUrl: alamat(origin), terbayar,
      jamaah: jamaah.map((j) => ({ nama: j.nama_lengkap, kode_jamaah: j.kode_jamaah, kode_resi: hewan.find((h) => h.id === j.id_hewan)?.kode_resi ?? '' })),
      statusBayar: terbayar >= tagihan && jamaah.some((j) => j.status_bayar === 'LUNAS') ? 'LUNAS' : terbayar > 0 ? 'DP' : 'BELUM_BAYAR',
    }),
  }], workspace.is_demo)
}

/** Perubahannya sudah tersimpan: gagal menyiapkan pesan dilaporkan sebagai gagal kirim, bukan sebagai galat. */
export const amankanWa = (janji: Promise<HasilWa | null>, id: string, nama: string): Promise<HasilWa> =>
  janji.then((h) => h ?? KOSONG).catch((e) => {
    console.error('[wa] Gagal menyiapkan pesan:', e)
    return { ...KOSONG, gagal: 1, daftar_gagal: [{ id, nama }] }
  })
