import './uji-alias.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { jsPDF } from 'jspdf'

const { muatTeks } = await import('./cetak.ts')
const { tahunHijriah } = await import('./utils.ts')

test('tahun Hijriah, bukan Masehi', () => {
  assert.equal(tahunHijriah(new Date('2026-05-27T05:00:00Z')), '1447')
  assert.equal(tahunHijriah(new Date('2026-12-30T05:00:00Z')), '1448')
})

test('nama panjang di label PVC utuh', () => {
  const pdf = new jsPDF({ unit: 'mm' })
  pdf.setFont('helvetica', 'bold')
  const kotak = { lebar: 80.6, tinggi: 53.98 * 0.28, maks: 13, min: 7, spasi: 0.43 }
  const nama = 'Raden Mas Haji Muhammad Abdurrahman Wahid Kusumaningrat bin Haji Sulaiman Al-Bantani Prawirodirdjo Notonegoro'
  assert.ok(nama.length >= 108)
  for (const teks of [nama, 'W'.repeat(108)]) {
    const r = muatTeks(pdf, teks, kotak)
    assert.equal(r.baris.join('').replace(/\s/g, ''), teks.replace(/\s/g, ''))
    assert.ok(r.baris.length * r.tinggiBaris <= kotak.tinggi)
  }
  assert.deepEqual(muatTeks(pdf, 'Siti Aminah', kotak).huruf, 13)
  // Bila benar-benar tidak muat, terlihat terpotong
  assert.match(muatTeks(pdf, 'kata '.repeat(400), kotak).baris.at(-1), /…$/)
})
