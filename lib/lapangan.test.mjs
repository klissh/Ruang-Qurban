import test from 'node:test'
import assert from 'node:assert/strict'
import { alasanBaku, bisaTerimaJamaah, cocokJenis, cocokPenerimaan, cocokPengantaran, FASE_SEMBELIH, hitungKantong, hpUntukTautan, kelompokHewan, nomorJamaah, normalisasiHp, persen, statusBerikutnya, statusMundur, sudahDisembelih } from './lapangan.ts'
import { STATUS_ORDER } from '../types/index.ts'
import { idGoogleDrive } from './utils.ts'

test('progres sembelih menghitung semua hewan yang sudah dipotong', () => {
  const semua = ['TERDAFTAR', 'SAMPAI_MASJID', 'MENUNGGU_SEMBELIH', 'DIPANGGIL', 'SEDANG_DISEMBELIH', 'SUDAH_DISEMBELIH', 'PENGULITAN', 'PENCACAHAN', 'PACKING', 'SELESAI']
  assert.deepEqual(FASE_SEMBELIH.flatMap((f) => f.status), semua)
  assert.deepEqual(STATUS_ORDER, semua)
  assert.deepEqual(semua.filter(sudahDisembelih), semua.slice(5))
  assert.equal(persen(4, 8), 50)
  assert.equal(persen(299, 300), 99)
  assert.equal(persen(0, 0), 0)
})

test('tahap berikutnya', () => {
  assert.equal(statusBerikutnya('TERDAFTAR'), 'SAMPAI_MASJID')
  assert.equal(statusBerikutnya('MENUNGGU_SEMBELIH'), 'DIPANGGIL')
  assert.equal(statusBerikutnya('SUDAH_DISEMBELIH'), 'PENGULITAN')
  assert.equal(statusBerikutnya('PACKING'), 'SELESAI')
  assert.equal(statusBerikutnya('SELESAI'), null)
  assert.ok(statusMundur('SELESAI', 'PACKING'))
  assert.ok(!statusMundur('PACKING', 'SELESAI') && !statusMundur('SELESAI', 'SELESAI'))
})

test('kantong yang disedekahkan tidak ikut dihitung', () => {
  const j = (metode_ambil, sudah_dipacking) => ({ metode_ambil, sudah_dipacking })
  assert.deepEqual(hitungKantong([j('DIANTAR', true), j('AMBIL_SENDIRI', false), j('DISEDEKAHKAN', false), j('DISEDEKAHKAN', true)]), { terlabel: 1, total: 2 })
  assert.deepEqual(hitungKantong([]), { terlabel: 0, total: 0 })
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

test('nomor jamaah mengikuti kode, bukan urutan', () => {
  assert.equal(nomorJamaah({ kode_jamaah: 'SAPI-A01-7' }, 2), 7)
  assert.equal(nomorJamaah({ kode_jamaah: null }, 2), 3)
  assert.equal(nomorJamaah({ kode_jamaah: 'KMB-001' }, 0), 1)
})

test('filter penerimaan', () => {
  const h = (status, status_penerimaan, nametag_terpasang = false) => ({ status, status_penerimaan, nametag_terpasang })
  assert.ok(cocokPenerimaan(h('TERDAFTAR', 'BELUM_TIBA'), 'BELUM_TIBA'))
  assert.ok(!cocokPenerimaan(h('PACKING', 'BELUM_TIBA'), 'BELUM_TIBA')) // data lama tidak ditagih check-in
  assert.ok(cocokPenerimaan(h('SAMPAI_MASJID', 'TERVERIFIKASI'), 'TANPA_NAMETAG'))
  assert.ok(!cocokPenerimaan(h('SAMPAI_MASJID', 'TERVERIFIKASI', true), 'TANPA_NAMETAG'))
  assert.ok(cocokPenerimaan(h('TERDAFTAR', 'SALAH_ALAMAT'), 'SALAH_ALAMAT'))
})

test('hanya ID Google Drive asli yang boleh masuk iframe', () => {
  const id = '1AbCdEfGhIjK_-9'
  for (const url of [`https://drive.google.com/file/d/${id}/view?usp=sharing`, `https://drive.google.com/open?id=${id}`, `https://drive.google.com/uc?export=view&id=${id}`])
    assert.equal(idGoogleDrive(url), id, url)
  for (const url of [`https://evil.id/file/d/${id}/preview`, `https://drive.google.com.evil.id/file/d/${id}`, `https://evil.id/?u=https://drive.google.com/file/d/${id}`, 'https://drive.google.com/drive/folders/abc', 'javascript:alert(1)'])
    assert.equal(idGoogleDrive(url), null, url)
})

test('jamaah hanya masuk ke hewan setipe yang belum disembelih', () => {
  assert.deepEqual(STATUS_ORDER.filter(bisaTerimaJamaah), ['TERDAFTAR', 'SAMPAI_MASJID', 'MENUNGGU_SEMBELIH'])
  assert.deepEqual([['SAPI-A01', 'SAPI'], ['SAPI-B01', 'SAPI'], ['KMB-001', 'KAMBING']].map(([kode_resi, jenis_hewan]) => kelompokHewan({ kode_resi, jenis_hewan })), ['SAPI-A', 'SAPI-B', 'KAMBING'])
})

test('alasan gagal hanya dari daftar baku', () => {
  assert.equal(alasanBaku('Alamat belum ketemu'), 'Alamat belum ketemu')
  assert.equal(alasanBaku('telepon 081234567890'), null)
  assert.equal(alasanBaku(null), null)
})
