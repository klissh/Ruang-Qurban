import { teksPermintaanCatatan } from '@/lib/permintaan'
import { labelPaket, namaPaket } from '@/lib/paket'
import { BAYAR_CONFIG, METODE_AMBIL, STATUS_ANTAR_CONFIG, STATUS_CONFIG } from '@/lib/statusLabels'
import type { Bayar, JenisHewan, MetodeAmbil, Paket, PermintaanTampil, StatusAntar, StatusBayar, StatusHewan } from '@/types'

export interface HewanRekap { id: string; kode_resi: string; jenis_hewan: JenisHewan; id_paket: string; status: StatusHewan; kode_publik: string }
export interface JamaahRekap extends Bayar {
  id_hewan: string | null; kode_jamaah: string | null; nama_lengkap: string; atas_nama: string | null; no_hp: string | null
  alamat_lengkap: string | null; metode_ambil: MetodeAmbil; catatan_khusus: string | null; permintaan?: PermintaanTampil[]; diverifikasi_pada: string | null
  kode_lacak?: string // kode Tanda Terima; tanpa itu dipakai kode hewannya
  status_antar: StatusAntar; waktu_antar: string | null; diantar_oleh: string | null
}
type Baris = (string | number | null)[]

/** Isian orang yang diawali tanda rumus diberi petik, supaya tidak dijalankan bila rekap disimpan ulang sebagai CSV. */
const amankan = (v: Baris[number]) => typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v

/** Jumlah tagihan, terbayar, dan sisa. Kelebihan bayar satu orang tidak menutupi kekurangan orang lain. */
export function hitungBayar(jamaah: Pick<Bayar, 'nominal_tagihan' | 'nominal_terbayar' | 'status_bayar'>[]) {
  const total = { tagihan: 0, terbayar: 0, sisa: 0, LUNAS: 0, DP: 0, BELUM_BAYAR: 0 }
  for (const j of jamaah) {
    total.tagihan += j.nominal_tagihan
    total.terbayar += j.nominal_terbayar
    if (j.status_bayar !== 'LUNAS') total.sisa += Math.max(0, j.nominal_tagihan - j.nominal_terbayar)
    total[j.status_bayar]++
  }
  return total
}

/** Isi tiga lembar laporan akhir DKM. */
export function susunRekap({ masjid, periode, dibuat, paket, hewan, jamaah }: {
  masjid: string; periode: string; dibuat: string; paket: Pick<Paket, 'id' | 'kode_huruf' | 'nama' | 'jenis_hewan'>[]; hewan: HewanRekap[]; jamaah: JamaahRekap[]
}): Record<'Ringkasan' | 'Jamaah' | 'Hewan', Baris[]> {
  const perId = new Map(hewan.map((h) => [h.id, h]))
  const tulisPaket = new Map(paket.map((p) => [p.id, namaPaket(p)]))
  const perHewan = new Map<string, JamaahRekap[]>()
  for (const j of jamaah) if (j.id_hewan) perHewan.set(j.id_hewan, [...(perHewan.get(j.id_hewan) ?? []), j])
  const bayar = hitungBayar(jamaah)
  const waktu = (t: string | null) => t && new Date(t).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' })
  const hitung = <T extends string>(judul: string, konfig: Record<T, { label: string }>, nilai: T[]): Baris[] => [
    [], [judul, 'Jumlah'],
    ...(Object.keys(konfig) as T[]).map((k): Baris => [konfig[k].label, nilai.filter((v) => v === k).length]),
  ]
  const diantar = jamaah.filter((j) => j.metode_ambil === 'DIANTAR')

  const lembar = {
    Ringkasan: [
      ['Rekap Qurban', masjid], ['Periode', periode], ['Dibuat', dibuat],
      [], ['Hewan', 'Jumlah'],
      ['Sapi', hewan.filter((h) => h.jenis_hewan === 'SAPI').length],
      ['Kambing', hewan.filter((h) => h.jenis_hewan === 'KAMBING').length],
      ...paket.map((p): Baris => [`${labelPaket(p)} (${p.nama})`, hewan.filter((h) => h.id_paket === p.id).length]).filter((b) => b[1]),
      ['Jamaah', jamaah.length],
      [], ['Pembayaran', 'Rupiah'],
      ['Total tagihan', bayar.tagihan], ['Total terbayar', bayar.terbayar], ['Sisa belum dibayar', bayar.sisa],
      ...hitung<StatusBayar>('Status pembayaran', BAYAR_CONFIG, jamaah.map((j) => j.status_bayar)),
      ...hitung<StatusHewan>('Status hewan', STATUS_CONFIG, hewan.map((h) => h.status)),
      ...hitung<MetodeAmbil>('Metode ambil', METODE_AMBIL, jamaah.map((j) => j.metode_ambil)),
      ...hitung<StatusAntar>('Pengantaran (yang diantar kurir)', STATUS_ANTAR_CONFIG, diantar.map((j) => j.status_antar)),
    ],
    Jamaah: [
      ['Kode Hewan', 'Paket', 'Kode Jamaah', 'Kode Lacak', 'Nama', 'Atas Nama', 'No. HP', 'Alamat', 'Metode Ambil', 'Permintaan Khusus',
        'Tagihan', 'Terbayar', 'Status Bayar', 'Diverifikasi Oleh', 'Diverifikasi Pada', 'Status Pengambilan', 'Waktu', 'Oleh'],
      ...jamaah.map((j): Baris => [
        (j.id_hewan && perId.get(j.id_hewan)?.kode_resi) ?? '', tulisPaket.get(perId.get(j.id_hewan ?? '')?.id_paket ?? '') ?? '', j.kode_jamaah, j.kode_lacak ?? (j.id_hewan && perId.get(j.id_hewan)?.kode_publik) ?? '', j.nama_lengkap, j.atas_nama, j.no_hp, j.alamat_lengkap,
        METODE_AMBIL[j.metode_ambil].label, teksPermintaanCatatan(j) || null, j.nominal_tagihan, j.nominal_terbayar, BAYAR_CONFIG[j.status_bayar].label,
        j.diverifikasi_oleh, waktu(j.diverifikasi_pada),
        j.metode_ambil === 'DISEDEKAHKAN' ? '' : STATUS_ANTAR_CONFIG[j.status_antar].label, waktu(j.waktu_antar), j.diantar_oleh,
      ]),
    ],
    Hewan: [
      ['Kode Hewan', 'Paket', 'Jenis', 'Status', 'Jumlah Jamaah', 'Tagihan', 'Terbayar', 'Nama Jamaah'],
      ...hewan.map((h): Baris => {
        const isi = perHewan.get(h.id) ?? []
        const b = hitungBayar(isi)
        return [h.kode_resi, tulisPaket.get(h.id_paket) ?? '', h.jenis_hewan === 'SAPI' ? 'Sapi' : 'Kambing', STATUS_CONFIG[h.status].label, isi.length, b.tagihan, b.terbayar,
          isi.map((j) => j.nama_lengkap).join(', ')]
      }),
    ],
  }
  return { Ringkasan: lembar.Ringkasan.map((b) => b.map(amankan)), Jamaah: lembar.Jamaah.map((b) => b.map(amankan)), Hewan: lembar.Hewan.map((b) => b.map(amankan)) }
}
