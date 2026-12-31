import './uji-alias.mjs'
import { PAKET } from './uji-paket.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'

const { chipPanitia, chipPublik, infoHewan, pengajuanPerOrang, periksaPermintaan, permintaanPerJamaah, rekapKuota, susunRingkasan, teksPermintaanCatatan } = await import('./permintaan.ts')

const item = (kode, kuota = null, isi = {}) => ({ kode, label: kode[0].toUpperCase() + kode.slice(1), aktif: true, punya_kuota: kuota !== null, kuota_per_hewan: kuota, berlaku_untuk: 'SEMUA', ...isi })
const katalog = [item('kaki', 4), item('buntut', 1), item('iga', 4, { berlaku_untuk: 'SAPI' }), item('kepala', 1, { aktif: false }), item('tanpa_tulang')]
const aturan = (isi = {}) => ({ permintaan_aktif: true, maks_permintaan_sapi: 1, maks_permintaan_kambing: null, katalog_permintaan: katalog, ...isi })
const kode = (l) => l.map((i) => i.kode)

test('chip mengikuti saklar utama, jenis hewan, dan status item', () => {
  assert.deepEqual(kode(chipPublik(aturan(), 'SAPI')), ['kaki', 'buntut', 'iga', 'tanpa_tulang'])
  assert.deepEqual(kode(chipPublik(aturan(), 'KAMBING')), ['kaki', 'buntut', 'tanpa_tulang'])
  assert.deepEqual(chipPublik(aturan({ permintaan_aktif: false }), 'SAPI'), [])
  // Batas 0 hanya mematikan bagian berkuota di jenis hewan itu
  assert.deepEqual(kode(chipPublik(aturan({ maks_permintaan_kambing: 0 }), 'KAMBING')), ['tanpa_tulang'])
  assert.deepEqual(kode(chipPublik(aturan({ maks_permintaan_kambing: 0 }), 'SAPI')), ['kaki', 'buntut', 'iga', 'tanpa_tulang'])
  // Panitia tetap melihat pilihan mati yang sudah terlanjur dimiliki jamaah
  assert.deepEqual(kode(chipPanitia(aturan({ permintaan_aktif: false }), 'SAPI', ['kepala'])), ['kepala'])
})

test('batas per orang hanya menghitung bagian berkuota', () => {
  assert.equal(periksaPermintaan(aturan(), 'SAPI', []), null)
  assert.equal(periksaPermintaan(aturan(), 'SAPI', ['kaki', 'tanpa_tulang']), null)
  assert.match(periksaPermintaan(aturan(), 'SAPI', ['kaki', 'buntut']), /maksimal 1/)
  assert.equal(periksaPermintaan(aturan({ maks_permintaan_sapi: 2 }), 'SAPI', ['kaki', 'buntut']), null)
  assert.equal(periksaPermintaan(aturan(), 'KAMBING', ['kaki', 'buntut']), null) // null = bebas
  assert.equal(periksaPermintaan(aturan({ maks_permintaan_sapi: 0 }), 'SAPI', ['tanpa_tulang']), null)
  assert.match(periksaPermintaan(aturan({ maks_permintaan_sapi: 0 }), 'SAPI', ['kaki', 'tanpa_tulang']), /bagian hewan tidak tersedia untuk sapi/)
  for (const [a, jenis, k] of [
    [aturan(), 'KAMBING', ['iga']], [aturan(), 'SAPI', ['kepala']], [aturan(), 'SAPI', ['ekor']], [aturan(), 'SAPI', ['tanpa_tulang', 'tanpa_tulang']],
    [aturan({ permintaan_aktif: false }), 'SAPI', ['kaki']], [aturan({ permintaan_aktif: false }), 'SAPI', ['tanpa_tulang']],
  ]) assert.ok(periksaPermintaan(a, jenis, k), JSON.stringify([jenis, k]))
})

test('rekap kuota satu sapi: hanya bagian berkuota yang diminta', () => {
  const rekap = (jenis, orang) => rekapKuota(aturan(), jenis, orang).map((r) => `${r.label} ${r.jumlah}/${r.kuota}`)
  assert.deepEqual(rekap('SAPI', [['kaki'], ['kaki', 'tanpa_tulang'], ['buntut'], []]), ['Kaki 2/4', 'Buntut 1/1'])
  assert.deepEqual(rekap('SAPI', Array(5).fill(['kaki'])), ['Kaki 5/4'])
  assert.deepEqual(rekap('SAPI', [['tanpa_tulang'], []]), [])
  assert.deepEqual(rekap('KAMBING', Array(5).fill(['kaki'])), [])
})

test('status pengajuan: yang melewati kuota rombongan masuk daftar tunggu', () => {
  const status = (jenis, orang) => pengajuanPerOrang(aturan(), jenis, orang).map((o) => o.map((p) => `${p.kode}${p.nomor ? `#${p.nomor}` : ''}${p.tunggu ? '!' : ''}`).join())
  assert.deepEqual(status('SAPI', [['buntut'], ['kaki', 'buntut'], []]), ['buntut#1', 'kaki#1,buntut#2!', ''])
  assert.equal(status('SAPI', Array(5).fill(['kaki']))[4], 'kaki#5!')
  assert.deepEqual(status('SAPI', [['kaki', 'tanpa_tulang']]), ['kaki,tanpa_tulang']) // sendirian: tanpa nomor
  assert.deepEqual(status('SAPI', [['tanpa_tulang'], ['tanpa_tulang']]), ['tanpa_tulang', 'tanpa_tulang'])
  assert.deepEqual(status('KAMBING', [['buntut'], ['buntut']]), ['buntut', 'buntut']) // satu ekor per nama, tidak berebut
})

const minta = (id, hewan, status, sumber = hewan, k = 'kaki') => ({ id, id_jamaah: `j${id}`, id_hewan: hewan, kode_item: k, label_item: 'Kaki', status, id_hewan_sumber: status === 'CADANGAN' ? null : sumber, urutan_antrean: id })
const hewan = [['a1', 'SAPI-A01', 'PENGULITAN'], ['a2', 'SAPI-A02', 'TERDAFTAR'], ['a3', 'SAPI-A03', 'SELESAI'], ['b1', 'SAPI-B01', 'TERDAFTAR']]
  .map(([id, kode_resi, status]) => ({ id, kode_resi, status, id_paket: `id-${kode_resi[5]}` }))

test('nomor antrean: Sapi A bersama, Sapi B sendiri', () => {
  const peta = infoHewan(hewan, PAKET)
  const per = permintaanPerJamaah([minta(1, 'a1', 'CADANGAN'), minta(2, 'b1', 'CADANGAN'), minta(3, 'a2', 'CADANGAN'), minta(4, 'a1', 'TERPENUHI_SURPLUS', 'a2')], peta)
  assert.deepEqual(['j1', 'j2', 'j3', 'j4'].map((j) => per.get(j)[0].nomor), [1, 1, 2, null])
  assert.equal(teksPermintaanCatatan({ permintaan: per.get('j4'), catatan_khusus: 'Titip RT' }), 'Kaki (ambil dari SAPI-A02). Catatan: Titip RT')
  assert.match(teksPermintaanCatatan({ permintaan: per.get('j1'), catatan_khusus: null }), /cadangan, belum dapat/)
})

test('ringkasan: hanya Sapi A, sisa stok tanpa hewan yang sudah dibagikan', () => {
  const jamaah = [...Array(7).keys()].map((i) => ({ id: `p${i}`, id_hewan: 'a2', nama_lengkap: `P${i}`, kode_jamaah: null }))
  const { item: [kaki], antrean, surplus } = susunRingkasan({
    katalog, paket: PAKET, hewan, jamaah,
    permintaan: [1, 2, 3].map((i) => minta(i, 'a1', 'TERKONFIRMASI')).concat(minta(4, 'a1', 'TERPENUHI_SURPLUS', 'a2'), minta(5, 'a1', 'CADANGAN'), minta(6, 'b1', 'CADANGAN')),
  })
  assert.deepEqual(kaki, { kode: 'kaki', label: 'Kaki', kapasitas: 12, terkonfirmasi: 3, surplus: 1, cadangan: 1, sisa_stok: 4, sisa_stok_penuh: 3 })
  assert.deepEqual([antrean.length, surplus.length, surplus[0].sumber], [1, 1, 'SAPI-A02'])
})

test('paket kustom mengikuti polanya: Sapi E ikut berbagi, Sapi F tidak', () => {
  const kustom = [{ id: 'e1', kode_resi: 'SAPI-E01', status: 'TERDAFTAR', id_paket: 'id-E' }, { id: 'f1', kode_resi: 'SAPI-F01', status: 'TERDAFTAR', id_paket: 'id-F' }]
  const per = permintaanPerJamaah([minta(1, 'a1', 'CADANGAN'), minta(2, 'e1', 'CADANGAN'), minta(3, 'f1', 'CADANGAN')], infoHewan([...hewan, ...kustom], PAKET))
  assert.deepEqual(['j1', 'j2', 'j3'].map((j) => per.get(j)[0].nomor), [1, 2, 1])
  assert.equal(susunRingkasan({ katalog, paket: PAKET, hewan: kustom, jamaah: [], permintaan: [] }).item[0].kapasitas, 4)
})
