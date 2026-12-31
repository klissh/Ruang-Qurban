import './uji-alias.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'

const { kotakQr, svgQr, tepiQr } = await import('./qr.ts')

test('QR punya zona tenang 4 modul di luar simbolnya', () => {
  for (const token of ['0123456789abcdef01234567', 'f'.repeat(24)]) {
    assert.equal(kotakQr(token).sisi, 25)
    const svg = svgQr(token, 15, 'mm')
    assert.match(svg, /viewBox="-4 -4 33 33"/)
    assert.match(svg, /width:19\.8mm;height:19\.8mm/)
    assert.match(svg, /background:#fff/)
  }
  assert.match(svgQr('0'.repeat(24), 21, 'mm'), /viewBox="-4 -4 29 29".*width:29mm/) // token serba angka: 21 modul
  assert.equal(tepiQr(15), 2.4)
})
