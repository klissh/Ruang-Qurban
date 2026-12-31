import type { AturanPermintaan, ItemPermintaan, JenisHewan, Paket, Permintaan, PermintaanTampil } from '@/types'

// Aturan permintaan bagian yang dipakai server maupun browser. Kuotanya sendiri dihitung database (migrasi 015).
// Diuji: node --test lib/permintaan.test.mjs

/** Item bawaan migrasi 015: boleh dimatikan, tidak bisa dihapus. */
export const KODE_BAWAAN = ['kaki', 'buntut', 'kepala', 'iga', 'tanpa_tulang', 'sembelih_sendiri']
export const MAKS_ITEM = 20

const cocok = (i: ItemPermintaan, jenis: JenisHewan) => i.berlaku_untuk === 'SEMUA' || i.berlaku_untuk === jenis

/** Batas bagian berkuota per orang: null = bebas, 0 = bagian hewan tidak bisa diminta. Aktivitas tidak pernah dibatasi. */
export const maksPermintaan = (a: AturanPermintaan, jenis: JenisHewan): number | null =>
  jenis === 'SAPI' ? a.maks_permintaan_sapi : a.maks_permintaan_kambing

/** Chip yang boleh dipilih pendaftar untuk jenis hewan ini. Batas 0 hanya menghilangkan bagian berkuota. */
export const chipPublik = (a: AturanPermintaan, jenis: JenisHewan): ItemPermintaan[] =>
  !a.permintaan_aktif ? [] : a.katalog_permintaan.filter((i) => i.aktif && cocok(i, jenis) && !(i.punya_kuota && maksPermintaan(a, jenis) === 0))

/** Chip di formulir panitia: yang aktif, ditambah yang terlanjur dimiliki jamaahnya. */
export const chipPanitia = (a: AturanPermintaan, jenis: JenisHewan, dimiliki: string[] = []): ItemPermintaan[] =>
  a.katalog_permintaan.filter((i) => cocok(i, jenis) && ((a.permintaan_aktif && i.aktif) || dimiliki.includes(i.kode)))

export const jumlahBerkuota = (chip: ItemPermintaan[], kode: string[]) => chip.filter((i) => i.punya_kuota && kode.includes(i.kode)).length

/** Pesan penolakan untuk permintaan satu orang di formulir publik, atau null bila sah. */
export function periksaPermintaan(a: AturanPermintaan, jenis: JenisHewan, kode: string[]): string | null {
  if (kode.length === 0) return null
  if (!a.permintaan_aktif) return 'Masjid ini tidak menerima permintaan khusus'
  const maks = maksPermintaan(a, jenis)
  if (maks === 0 && jumlahBerkuota(a.katalog_permintaan, kode) > 0) return `Permintaan bagian hewan tidak tersedia untuk ${jenis === 'SAPI' ? 'sapi' : 'kambing'}`
  if (new Set(kode).size !== kode.length) return 'Permintaan yang sama dipilih dua kali'
  const chip = chipPublik(a, jenis)
  if (kode.some((k) => !chip.some((i) => i.kode === k))) return 'Permintaan khusus hanya bisa dipilih dari pilihan panitia'
  if (maks !== null && jumlahBerkuota(chip, kode) > maks) return `Pilih maksimal ${maks} bagian terbatas untuk tiap orang`
  return null
}

/** Bagian berkuota yang diminta dalam satu sapi, dengan jumlah peminatnya. Kambing satu ekor per nama, jadi tidak pernah berebut. */
export const rekapKuota = (a: AturanPermintaan, jenis: JenisHewan, perOrang: string[][]): { kode: string; label: string; kuota: number; jumlah: number }[] =>
  jenis === 'KAMBING' ? [] : chipPublik(a, jenis).filter((i) => i.punya_kuota)
    .map((i) => ({ kode: i.kode, label: i.label, kuota: i.kuota_per_hewan ?? 0, jumlah: perOrang.filter((k) => k.includes(i.kode)).length }))
    .filter((i) => i.jumlah > 0)

export interface Pengajuan { kode: string; label: string; berkuota: boolean; nomor: number | null; tunggu: boolean }

/** Perkiraan jujur tiap permintaan dalam satu rombongan, urut nama. Kepastiannya baru ada setelah disetujui panitia. */
export function pengajuanPerOrang(a: AturanPermintaan, jenis: JenisHewan, perOrang: string[][]): Pengajuan[][] {
  const berebut = jenis === 'SAPI' && perOrang.length > 1
  const urut = new Map<string, number>()
  return perOrang.map((kode) => chipPublik(a, jenis).filter((i) => kode.includes(i.kode)).map((i) => {
    const nomor = (urut.get(i.kode) ?? 0) + 1
    urut.set(i.kode, nomor)
    const antre = berebut && i.punya_kuota
    return { kode: i.kode, label: i.label, berkuota: i.punya_kuota, nomor: antre ? nomor : null, tunggu: antre && nomor > (i.kuota_per_hewan ?? 0) }
  }))
}

/** Kode hewan, dan apakah paketnya ikut berbagi sisa bagian. */
type InfoHewan = Map<string, { kode_resi: string; ikut_surplus: boolean }>

export function infoHewan(hewan: { id: string; kode_resi: string; id_paket: string }[], paket: Pick<Paket, 'id' | 'ikut_surplus'>[]): InfoHewan {
  const berbagi = new Set(paket.filter((p) => p.ikut_surplus).map((p) => p.id))
  return new Map(hewan.map((h) => [h.id, { kode_resi: h.kode_resi, ikut_surplus: berbagi.has(h.id_paket) }]))
}

/** Permintaan tiap jamaah siap tampil. `daftar` harus urut antrean. */
export function permintaanPerJamaah(daftar: Permintaan[], hewan: InfoHewan): Map<string, PermintaanTampil[]> {
  const hasil = new Map<string, PermintaanTampil[]>()
  const urut = new Map<string, number>()
  for (const p of daftar) {
    let nomor: number | null = null
    if (p.status === 'CADANGAN') {
      // Sapi paket masjid mengantre bersama untuk sisa stok; hewan titipan dan kambing hanya menunggu di hewannya sendiri
      const antrean = `${hewan.get(p.id_hewan)?.ikut_surplus ? '' : p.id_hewan}|${p.kode_item}`
      nomor = (urut.get(antrean) ?? 0) + 1
      urut.set(antrean, nomor)
    }
    const isi: PermintaanTampil = {
      id: p.id, kode_item: p.kode_item, label_item: p.label_item, status: p.status, nomor,
      sumber: p.status === 'TERPENUHI_SURPLUS' ? hewan.get(p.id_hewan_sumber ?? '')?.kode_resi ?? 'sapi lain' : null,
    }
    hasil.set(p.id_jamaah, [...(hasil.get(p.id_jamaah) ?? []), isi])
  }
  return hasil
}

/** Tulisan untuk label, laporan, dan kurir: "Kaki (ambil dari SAPI-A02), Buntut (cadangan, belum dapat)". */
export const teksPermintaan = (daftar: PermintaanTampil[] = []): string => daftar.map((p) =>
  p.status === 'CADANGAN' ? `${p.label_item} (cadangan, belum dapat)`
    : p.sumber ? `${p.label_item} (ambil dari ${p.sumber})` : p.label_item).join(', ')

/** Permintaan dan catatan internal dalam satu baris. */
export const teksPermintaanCatatan = (j: { permintaan?: PermintaanTampil[]; catatan_khusus: string | null }): string =>
  [teksPermintaan(j.permintaan), j.catatan_khusus && `Catatan: ${j.catatan_khusus}`].filter(Boolean).join('. ')

export interface RingkasanItem {
  kode: string; label: string; kapasitas: number; terkonfirmasi: number; surplus: number; cadangan: number
  sisa_stok: number; sisa_stok_penuh: number // penuh = hanya dari sapi yang sudah 7/7
}
export interface BarisAntrean { id: string; label: string; nama: string; kode_jamaah: string | null; hewan: string; sumber: string | null; nomor: number | null }
export interface RingkasanKuota { item: RingkasanItem[]; antrean: BarisAntrean[]; surplus: BarisAntrean[] }

/** Kuota seluruh sapi paket masjid di periode aktif. Rumus sisa stoknya sama dengan alokasi_cadangan_surplus(). */
export function susunRingkasan({ katalog, paket, hewan, jamaah, permintaan }: {
  katalog: ItemPermintaan[]
  paket: Pick<Paket, 'id' | 'ikut_surplus'>[]
  hewan: { id: string; kode_resi: string; id_paket: string; status: string }[]
  jamaah: { id: string; id_hewan: string | null; nama_lengkap: string; kode_jamaah: string | null }[]
  permintaan: Permintaan[]
}): RingkasanKuota {
  const info = infoHewan(hewan, paket)
  const sapi = hewan.filter((h) => info.get(h.id)!.ikut_surplus)
  const orang = new Map(jamaah.map((j) => [j.id, j]))
  const isi = new Map<string, number>()
  for (const { id_hewan } of jamaah) if (id_hewan) isi.set(id_hewan, (isi.get(id_hewan) ?? 0) + 1)
  const milik = permintaan.filter((p) => info.get(p.id_hewan)?.ikut_surplus)
  const tampil = permintaanPerJamaah(permintaan, info)
  const baris = (status: Permintaan['status']) => milik.filter((p) => p.status === status).map((p): BarisAntrean => {
    const t = tampil.get(p.id_jamaah)?.find((x) => x.id === p.id)
    const j = orang.get(p.id_jamaah)
    return {
      id: p.id, label: p.label_item, nama: j?.nama_lengkap ?? '-', kode_jamaah: j?.kode_jamaah ?? null,
      hewan: info.get(p.id_hewan)?.kode_resi ?? '-', sumber: t?.sumber ?? null, nomor: t?.nomor ?? null,
    }
  })
  return {
    item: katalog.filter((i) => i.punya_kuota && i.berlaku_untuk !== 'KAMBING').map((i) => {
      const ini = milik.filter((p) => p.kode_item === i.kode)
      const kuota = i.kuota_per_hewan ?? 0
      const sisa = sapi.filter((h) => h.status !== 'SELESAI').map((h) => ({
        penuh: (isi.get(h.id) ?? 0) >= 7,
        n: Math.max(0, kuota - ini.filter((p) => p.id_hewan_sumber === h.id).length),
      }))
      const jumlah = (status: Permintaan['status']) => ini.filter((p) => p.status === status).length
      return {
        kode: i.kode, label: i.label, kapasitas: kuota * sapi.length,
        terkonfirmasi: jumlah('TERKONFIRMASI'), surplus: jumlah('TERPENUHI_SURPLUS'), cadangan: jumlah('CADANGAN'),
        sisa_stok: sisa.reduce((a, s) => a + s.n, 0), sisa_stok_penuh: sisa.reduce((a, s) => a + (s.penuh ? s.n : 0), 0),
      }
    }),
    antrean: baris('CADANGAN'), surplus: baris('TERPENUHI_SURPLUS'),
  }
}
