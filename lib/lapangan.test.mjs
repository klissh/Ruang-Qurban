import test from 'node:test'
import assert from 'node:assert/strict'
import { cocokJenis, cocokPengantaran, hpUntukTautan, normalisasiHp, persen, statusBerikutnya, statusMundur, sudahDisembelih } from './lapangan.ts'

test('progres sembelih menghitung semua hewan yang sudah dipotong', () => {
  const semua = ['TERDAFTAR', 'SAMPAI_MASJID', 'MENUNGGU_SEMBELIH', 'SEDANG_DISEMBELIH', 'SUDAH_DISEMBELIH', 'PENCACAHAN', 'PACKING', 'SELESAI']
  assert.deepEqual(semua.filter(sudahDisembelih), semua.slice(4))
  assert.equal(persen(4, 8), 50)
  assert.equal(persen(299, 300), 99)
  assert.equal(persen(0, 0), 0)
})

test('tahap berikutnya', () => {
  assert.equal(statusBerikutnya('TERDAFTAR'), 'SAMPAI_MASJID')
  assert.equal(statusBerikutnya('MENUNGGU_SEMBELIH'), 'SEDANG_DISEMBELIH')
  assert.equal(statusBerikutnya('PACKING'), 'SELESAI')
  assert.equal(statusBerikutnya('SELESAI'), null)
  assert.ok(statusMundur('SELESAI', 'PACKING'))
  assert.ok(!statusMundur('PACKING', 'SELESAI') && !statusMundur('SELESAI', 'SELESAI'))
})

test('nomor HP', () => {
  for (const hp of ['0812-3456-7890', '+62 812 3456 7890', '62812 34567890', '81234567890', '+62 0812 3456 7890', '0062 81234567890'])
    assert.equal(normalisasiHp(hp), '6281234567890', hp)
  assert.equal(normalisasiHp('0627 31234'), '6262731234') // kode area 062x tidak ikut terpotong
  assert.equal(hpUntukTautan('0812-3456-7890'), '6281234567890')
  for (const kosong of [null, '', '-', '0812']) assert.equal(hpUntukTautan(kosong), null)
})

test('pencarian pengantaran', () => {
  const j = { nama_lengkap: 'Siti Nurhaliza', kode_jamaah: 'SAPI-A01-2', no_hp: '+62 812-3456-781', alamat_lengkap: 'Jl. Melati No. 2 RT 03' }
  for (const q of ['', 'siti', 'a01-2', 'SAPI-A01', 'melati', 'rt 03', '0812 3456', '3456781', '62812']) assert.ok(cocokPengantaran(j, 'SAPI-A01', q), q)
  for (const q of ['budi', '0813', 'mawar', 'KMB']) assert.ok(!cocokPengantaran(j, 'SAPI-A01', q), q)
  assert.ok(!cocokPengantaran({ ...j, no_hp: null, alamat_lengkap: null }, undefined, '0812'))
})

test('filter jenis', () => {
  const b = { kode_resi: 'SAPI-B01', jenis_hewan: 'SAPI' }
  assert.deepEqual(['SEMUA', 'SAPI-A', 'SAPI-B', 'KAMBING'].map((f) => cocokJenis(b, f)), [true, false, true, false])
})
