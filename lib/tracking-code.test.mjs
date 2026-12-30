import './uji-alias.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

process.env.SUPABASE_SERVICE_ROLE_KEY = 'garam-uji'
const { buatKodeLacak, hashIp, HURUF_KODE } = await import('./tracking-code.ts')

test('kode 12 huruf, bentuk seragam, sebaran rata', () => {
  assert.equal(new Set(HURUF_KODE).size, 30)
  assert.doesNotMatch(HURUF_KODE, /[ILOU01]/)
  const n = 20_000, hitung = {}, semua = new Set()
  for (let i = 0; i < n; i++) {
    const k = buatKodeLacak()
    assert.match(k, /^[A-HJKMNP-TV-Z2-9]{4}(-[A-HJKMNP-TV-Z2-9]{4}){2}$/)
    semua.add(k)
    for (const c of k.replaceAll('-', '')) hitung[c] = (hitung[c] ?? 0) + 1
  }
  assert.equal(semua.size, n)
  // Khi-kuadrat 29 derajat bebas: di atas 90 hampir mustahil bila rata, sedangkan bias modulo menghasilkan ribuan
  const harap = n * 12 / 30
  assert.ok(Object.values(hitung).reduce((a, h) => a + (h - harap) ** 2 / harap, 0) < 90)
})

test('pembuat kode hanya memakai randomBytes', () => {
  const isi = fs.readFileSync(new URL('./tracking-code.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(isi, /Math\.random/)
  assert.match(isi, /randomBytes\(12\)/)
})

test('hash IP tetap untuk IP yang sama dan tidak memuat IP', () => {
  assert.equal(hashIp('10.0.0.1'), hashIp('10.0.0.1'))
  assert.notEqual(hashIp('10.0.0.1'), hashIp('10.0.0.2'))
  assert.match(hashIp('10.0.0.1'), /^[0-9a-f]{64}$/)
})
