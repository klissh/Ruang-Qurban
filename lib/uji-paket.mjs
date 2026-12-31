// Contoh paket untuk pengujian: empat bawaan A sampai D, ditambah tiga paket kustom.
const POLA = {
  SAPI_MASJID:    { jenis_hewan: 'SAPI',    model_harga: 'PER_ORANG', butuh_kedatangan: false, ikut_surplus: true,  max_slot: 7 },
  SAPI_TITIP:     { jenis_hewan: 'SAPI',    model_harga: 'PER_EKOR',  butuh_kedatangan: true,  ikut_surplus: false, max_slot: 7 },
  KAMBING_MASJID: { jenis_hewan: 'KAMBING', model_harga: 'PER_EKOR',  butuh_kedatangan: false, ikut_surplus: false, max_slot: 1 },
  KAMBING_TITIP:  { jenis_hewan: 'KAMBING', model_harga: 'PER_EKOR',  butuh_kedatangan: true,  ikut_surplus: false, max_slot: 1 },
}
const buat = (kode_huruf, pola_paket, nama, harga) => ({
  id: `id-${kode_huruf}`, kode_huruf, pola_paket, ...POLA[pola_paket], nama, deskripsi: null, harga, porsi: null, aktif: true, is_default: kode_huruf < 'E',
})
export const PAKET = [
  buat('A', 'SAPI_MASJID', 'Sapi Paket Masjid', 3_500_000), buat('B', 'SAPI_TITIP', 'Sapi Penitipan Sendiri', 1_000_000),
  buat('C', 'KAMBING_MASJID', 'Kambing Paket Masjid', 3_000_000), buat('D', 'KAMBING_TITIP', 'Kambing Penitipan Sendiri', 100_000),
  buat('E', 'SAPI_MASJID', 'Sapi Limousin', 5_000_000), buat('F', 'SAPI_TITIP', 'Sapi Titip VIP', 1_500_000), buat('G', 'KAMBING_MASJID', 'Kambing Super', 4_000_000),
]
export const P = Object.fromEntries(PAKET.map((p) => [p.kode_huruf, p]))
