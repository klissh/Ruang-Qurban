import './uji-alias.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'

const { formatKodeLacak, kodeDicari, kodeSah } = await import('./kodeLacak.ts')
const ketik = (teks) => [...teks].reduce((isi, c) => formatKodeLacak(isi + c), '')

test('kode seragam 12 huruf tidak terpotong', () => {
  for (const t of ['K7QM-2XRT-9BHN', 'k7qm2xrt9bhn', ' k7qm 2xrt 9bhn ', 'K7QM - 2XRT - 9BHN\n']) assert.equal(formatKodeLacak(t), 'K7QM-2XRT-9BHN', t)
  assert.equal(ketik('k7qm2xrt9bhn'), 'K7QM-2XRT-9BHN')
  // Kebetulan diawali DFT
  assert.equal(ketik('DFTM2XRT9BHN'), 'DFTM-2XRT-9BHN')
  assert.ok(kodeSah(kodeDicari('dftm-2xrt-9bhn')))
})

test('kode lama tetap diterima', () => {
  for (const t of ['DFT-SKX3-ABCD', 'dftskx3abcd', ' dft skx3 abcd ']) assert.equal(formatKodeLacak(t), 'DFT-SKX3-ABCD', t)
  assert.equal(ketik('DFTSKX3ABCD'), 'DFT-SKX3-ABCD')
  assert.equal(formatKodeLacak('demo2026'), 'DEMO-2026')
  assert.equal(kodeDicari('DFTSKX32'), 'DFTS-KX32')
  for (const t of ['DEMO-2026', 'DFT-SKX3-ABCD', 'DFTS-KX32']) assert.ok(kodeSah(t), t)
})

test('bentuk lain ditolak', () => {
  for (const t of ['', 'DFT', 'DFT-SKX3', 'DFT-SKX3-ABC', 'K7QM-2XRT-9BH', 'K7QM-2XRT-9BHN-AAAA', 'K7QM2XRT9BHN', 'SAPI-A01', "K7QM-2XRT-' OR"]) assert.ok(!kodeSah(t), t)
  assert.equal(formatKodeLacak(''), '')
})
