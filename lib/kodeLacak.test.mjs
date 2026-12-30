import './uji-alias.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'

const { formatKodeLacak, KODE_DAFTAR, KODE_RESI, kodeDicari } = await import('./kodeLacak.ts')

test('kode pendaftaran utuh, tidak terpotong menjadi kode resi', () => {
  for (const t of ['DFT-SKX3-ABCD', 'dftskx3abcd', ' dft skx3 abcd ', 'DFT-SKX3-ABCDEF']) assert.equal(formatKodeLacak(t), 'DFT-SKX3-ABCD', t)
  assert.match(kodeDicari('dft-skx3-abcd'), KODE_DAFTAR)
  // Diketik huruf demi huruf
  let isi = ''
  for (const c of 'DFTSKX3ABCD') isi = formatKodeLacak(isi + c)
  assert.equal(isi, 'DFT-SKX3-ABCD')
  assert.equal(formatKodeLacak('DFT'), 'DFT')
  assert.equal(formatKodeLacak('DFT-S'), 'DFT-S')
})

test('kode resi hewan tetap XXXX-XXXX', () => {
  assert.equal(formatKodeLacak('demo2026'), 'DEMO-2026')
  assert.equal(formatKodeLacak('demo 2026 xx'), 'DEMO-2026')
  assert.equal(formatKodeLacak('dem'), 'DEM')
  assert.match(kodeDicari('demo-2026'), KODE_RESI)
  // Kode resi yang kebetulan diawali DFT masih bisa dicari
  assert.equal(kodeDicari(formatKodeLacak('DFTA-B2C3')), 'DFTA-B2C3')
  assert.doesNotMatch('DFTS-KX3', KODE_RESI)
})
