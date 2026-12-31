import './uji-alias.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'

const { bacaDraf, hapusDraf, simpanDraf } = await import('./drafDaftar.ts')
const isi = new Map()
globalThis.sessionStorage = { getItem: (k) => isi.get(k) ?? null, setItem: (k, v) => isi.set(k, v), removeItem: (k) => isi.delete(k) }

const info = { slug: 'masjid', permintaan_aktif: true, maks_permintaan_sapi: 1, maks_permintaan_kambing: 1, katalog_permintaan: [{ kode: 'kaki', label: 'Kaki', aktif: true, punya_kuota: true, kuota_per_hewan: 4, berlaku_untuk: 'SEMUA' }] }
const draf = {
  kunci: 'k', langkah: 'bagian', jenis: 'SAPI_A', minta: true, orang: Array.from({ length: 7 }, (_, i) => ({ nama: `N${i}`, kode: i ? [] : ['kaki', 'sudah_dihapus'] })),
  pendaftar: 'P', hp: '0812', alamat: 'A', sumber: null, pengirim: '', hpPengirim: '', metode: 'DIANTAR', transfer: null,
}

test('draf kembali utuh, tanpa pilihan yang sudah tidak ada di katalog', () => {
  simpanDraf('masjid', draf)
  const d = bacaDraf(info, ['SAPI_A'])
  assert.deepEqual(d.orang.map((o) => o.nama), draf.orang.map((o) => o.nama))
  assert.deepEqual(d.orang[0].kode, ['kaki'])
  assert.equal(d.langkah, 'bagian')
  assert.equal(d.kunci, 'k')
})

test('draf menyesuaikan pengaturan masjid yang berubah', () => {
  simpanDraf('masjid', draf)
  assert.equal(bacaDraf({ ...info, permintaan_aktif: false }, ['SAPI_A']).langkah, 'nama')
  const d = bacaDraf(info, ['SAPI_B', 'KAMBING'])
  assert.deepEqual([d.jenis, d.langkah, d.orang.length], [null, 'paket', 7])
})

test('draf masjid lain, draf rusak, dan draf yang dihapus tidak dipakai', () => {
  simpanDraf('masjid', draf)
  assert.equal(bacaDraf({ ...info, slug: 'lain' }, ['SAPI_A']), null)
  hapusDraf('masjid')
  assert.equal(bacaDraf(info, ['SAPI_A']), null)
  isi.set('daftar-qurban:masjid', '{rusak')
  assert.equal(bacaDraf(info, ['SAPI_A']), null)
})
