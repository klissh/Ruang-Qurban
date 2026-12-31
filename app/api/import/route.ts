import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { dbErrorResponse, layananOffline, parseBody, pesanDb, pesanZod, requireApiAccess } from '@/lib/access'
import { bacaPaket } from '@/lib/daftar'
import { LayananOfflineError } from '@/lib/errors'
import { pisahkanDuplikat, rapikanHp } from '@/lib/importParser'
import { fetchAllRows } from '@/lib/fetchAllRows'

const bodySchema = z.object({
  kelompokList: z.array(z.unknown()).min(1, 'Tidak ada data untuk diimport').max(1000, 'Maksimal 1000 kelompok per file'),
  // Hanya memeriksa duplikat untuk pratinjau, tidak menyimpan apa pun
  periksa: z.boolean().optional(),
})

const kelompokSchema = z.object({
  tipe: z.string().regex(/^[A-Z]$/, 'huruf paket tidak dikenal'),
  jamaahList: z.array(z.object({
    nama_lengkap:   z.string().trim().max(255),
    no_hp:          z.string().trim().max(20, 'No. HP maksimal 20 karakter').nullish(),
    alamat_lengkap: z.string().trim().max(1000).nullish(),
    metode_ambil:   z.enum(['DIANTAR', 'AMBIL_SENDIRI', 'DISEDEKAHKAN']).optional(),
    catatan_khusus: z.string().trim().max(500, 'Permintaan khusus maksimal 500 karakter').nullish(),
  })).max(7, 'Maksimal 7 orang per sapi'),
})

export async function POST(request: NextRequest) {
  const { access, response } = await requireApiAccess('data_hewan')
  if (response) return response
  const { body, response: invalid } = await parseBody(request, bodySchema)
  if (invalid) return invalid
  const { supabase, workspaceId } = access

  const imported : string[] = []
  const errors   : string[] = []

  let paket: Awaited<ReturnType<typeof bacaPaket>>
  try { paket = await bacaPaket(access) } catch (e) {
    if (e instanceof LayananOfflineError) return layananOffline()
    throw e
  }

  // Kelompok yang tidak valid dilaporkan dan dilewati, sisanya tetap diimport
  const validList = body.kelompokList.flatMap((raw, i) => {
    const hasil = kelompokSchema.safeParse(raw)
    if (!hasil.success) {
      errors.push(`Kelompok ke-${i + 1} dilewati: ${pesanZod(hasil.error)}`)
      return []
    }
    const jamaahList = hasil.data.jamaahList.filter((j) => j.nama_lengkap)
    const p = paket.find((x) => x.kode_huruf === hasil.data.tipe)
    if (!p || jamaahList.length > p.max_slot) {
      errors.push(`Kelompok ke-${i + 1} dilewati: ${p ? 'Kambing hanya untuk 1 orang' : `paket Tipe ${hasil.data.tipe} tidak ada di masjid ini`}`)
      return []
    }
    return jamaahList.length ? [{ ...hasil.data, id_paket: p.id, jamaahList }] : []
  })
  if (validList.length === 0) {
    return NextResponse.json({ error: errors[0] ?? 'Semua kelompok kosong' }, { status: 400 })
  }

  // ── Ambil periode aktif — wajib ada ──────────────────────────────────────
  const { data: periodeAktif, error: periodeErr } = await supabase
    .from('periode_qurban')
    .select('id')
    .eq('id_workspace', workspaceId)
    .eq('status', 'aktif')
    .maybeSingle()

  if (periodeErr) return dbErrorResponse(periodeErr, 'Gagal membaca periode aktif')

  if (!periodeAktif) {
    return NextResponse.json({
      error: 'Tidak ada periode aktif. Buat periode baru terlebih dahulu sebelum import.'
    }, { status: 409 })
  }

  const periodeId = periodeAktif.id

  // ── Lewati jamaah yang sudah terdaftar, misalnya berkas yang sama diunggah ulang ──
  const jamaahLama = await fetchAllRows((dari, sampai) => supabase
    .from('jamaah')
    .select('nama_lengkap, no_hp, hewan(tipe)')
    .eq('id_workspace', workspaceId)
    .eq('periode_id', periodeId)
    .is('deleted_at', null)
    .order('id')
    .range(dari, sampai))
  if (jamaahLama.error) return dbErrorResponse(jamaahLama.error, 'Gagal memeriksa jamaah yang sudah terdaftar')
  const terdaftar = (jamaahLama.data ?? []).map((j) => ({ ...j, tipe: (j.hewan as unknown as { tipe: string } | null)?.tipe ?? '' }))
  const { baru, dilewati, peringatan } = pisahkanDuplikat(validList, terdaftar, paket)

  if (body.periksa) return NextResponse.json({ sisa: baru.length, dilewati, peringatan })
  if (baru.length === 0) {
    return NextResponse.json({
      error: `Tidak ada yang ditambahkan: ${dilewati.length} jamaah di berkas ini sudah terdaftar pada periode aktif`,
    }, { status: 409 })
  }

  for (const [i, kelompok] of baru.entries()) {
    // Nomor aktif terkecil yang kosong; tiap periode dan paket mulai dari 01
    const { data: hewan, error: hewanErr } = await supabase.rpc('buat_hewan_baru', {
      p_periode_id: periodeId,
      p_id_paket: kelompok.id_paket,
    })
    if (hewanErr) {
      console.error('[import]', hewanErr.code, hewanErr.message)
      errors.push(`Gagal membuat hewan Tipe ${kelompok.tipe} (kelompok ke-${i + 1}): ${pesanDb(hewanErr, 'coba import lagi')}`)
      continue
    }
    const kode_resi: string = hewan.kode_resi

    const jamaahRows = kelompok.jamaahList
      .map((j) => ({
        id_workspace:   workspaceId,
        periode_id:     periodeId,
        id_hewan:       hewan.id,
        nama_lengkap:   j.nama_lengkap,
        no_hp:          rapikanHp(j.no_hp ?? '').hp || null,
        alamat_lengkap: j.alamat_lengkap || null,
        metode_ambil:   j.metode_ambil ?? 'DIANTAR',
        catatan_khusus: j.catatan_khusus || null,
      }))

    const baseTime = Date.now()
    let jamaahFailed = false

    for (let idx = 0; idx < jamaahRows.length; idx++) {
      const { error: jamaahErr } = await supabase.from('jamaah').insert({
        ...jamaahRows[idx],
        created_at: new Date(baseTime + idx * 200).toISOString(),
      })

      if (jamaahErr) {
        console.error('[import]', jamaahErr.code, jamaahErr.message)
        errors.push(`Jamaah "${jamaahRows[idx].nama_lengkap}" untuk ${kode_resi} gagal: ${pesanDb(jamaahErr, 'coba import lagi')}`)
        jamaahFailed = true
        break
      }
    }

    if (jamaahFailed) {
      // Hapus permanen hanya untuk Super Admin (RLS), jadi kelompok yang batal dihapus biasa
      const deleted_at = new Date().toISOString()
      await supabase.from('jamaah').update({ deleted_at }).eq('id_hewan', hewan.id)
      await supabase.from('hewan').update({ deleted_at }).eq('id', hewan.id)
      errors.push(`${kode_resi} dibatalkan — semua data kelompok ini dihapus`)
      continue
    }

    imported.push(kode_resi)
  }

  return NextResponse.json({
    imported:     imported.length,
    importedList: imported,
    dilewati:     dilewati.length,
    errors,
  })
}
