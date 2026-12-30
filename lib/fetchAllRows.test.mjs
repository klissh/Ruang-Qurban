import test from 'node:test'
import assert from 'node:assert/strict'
import { fetchAllRows } from './fetchAllRows.ts'

// Meniru PostgREST: .range() inklusif dan paling banyak 1.000 baris per respons
const tabel = (n) => {
  const baris = Array.from({ length: n }, (_, id) => ({ id }))
  const ambil = async (dari, sampai) => {
    ambil.kali++
    return { data: baris.slice(dari, Math.min(sampai + 1, dari + 1000)), error: null }
  }
  ambil.kali = 0
  return { baris, ambil }
}

test('semua baris terambil utuh dan berurutan, masjid kecil tetap satu query', async () => {
  for (const [n, kali] of [[0, 1], [999, 1], [1000, 2], [1001, 2], [2500, 3]]) {
    const { baris, ambil } = tabel(n)
    const { data, error } = await fetchAllRows(ambil)
    assert.equal(error, null)
    assert.deepEqual(data, baris, `${n} baris`)
    assert.equal(ambil.kali, kali, `${n} baris`)
  }
})

test('gagal di tengah jalan atau melewati batas tidak menghasilkan data sebagian', async () => {
  const { ambil } = tabel(1500)
  const putus = await fetchAllRows((a, b) => a ? Promise.resolve({ data: null, error: { message: 'putus' } }) : ambil(a, b))
  assert.deepEqual(putus, { data: null, error: { message: 'putus' } })
  const lewat = await fetchAllRows(tabel(50_000).ambil)
  assert.equal(lewat.data, null)
  assert.equal(lewat.error.code, 'TERLALU_BANYAK')
})
