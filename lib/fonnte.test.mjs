import './uji-alias.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'

const { buildPesanSelesai, kirimSemua, sendWhatsApp } = await import('./fonnte.ts')
const data = { namaJamaah: 'Budi', kodeResi: 'SAPI-A01', namaWorkspace: 'Masjid', kodePublik: 'ABCD-2345', baseUrl: 'https://contoh.id' }

test('pesan SELESAI menyebut dokumentasi hanya bila ada', () => {
  assert.match(buildPesanSelesai({ ...data, adaDokumentasi: true }), /dokumentasi/i)
  const tanpa = buildPesanSelesai({ ...data, adaDokumentasi: false })
  assert.doesNotMatch(tanpa, /dokumentasi/i)
  assert.match(tanpa, /tracking\?kode=ABCD-2345/)
})

test('permintaan ke Fonnte punya batas waktu dan kegagalannya tidak melempar', async (t) => {
  process.env.FONNTE_TOKEN = 'token-uji'
  t.after(() => { delete process.env.FONNTE_TOKEN })
  t.mock.method(console, 'error', () => {})
  t.mock.method(globalThis, 'fetch', async (_url, opsi) => {
    assert.ok(opsi.signal instanceof AbortSignal)
    throw new DOMException('habis waktu', 'TimeoutError')
  })
  assert.equal((await sendWhatsApp({ target: '081234567890', message: 'x', demo: false })).success, false)
})

test('workspace demo tidak pernah menghubungi Fonnte', async (t) => {
  process.env.FONNTE_TOKEN = 'token-uji'
  t.after(() => { delete process.env.FONNTE_TOKEN })
  const kirim = t.mock.method(globalThis, 'fetch', async () => Response.json({ status: true }))
  assert.deepEqual(await sendWhatsApp({ target: '081234567890', message: 'x', demo: true }), { success: false, reason: 'demo' })
  assert.equal(kirim.mock.callCount(), 0)
})

test('nomor yang tidak valid dilewati, tidak pernah dikirim sebagai 62', async (t) => {
  process.env.FONNTE_TOKEN = 'token-uji'
  t.after(() => { delete process.env.FONNTE_TOKEN })
  const kirim = t.mock.method(globalThis, 'fetch', async () => Response.json({ status: true }))
  for (const target of ['tidak ada', '', null, '-', '62', '0812'])
    assert.deepEqual(await sendWhatsApp({ target, message: 'x', demo: false }), { success: false, reason: 'nomor_tidak_valid' }, String(target))
  assert.equal(kirim.mock.callCount(), 0)
})

test('kirimSemua menghitung hasil sebenarnya dan menyebut siapa yang gagal', async (t) => {
  process.env.FONNTE_TOKEN = 'token-uji'
  t.after(() => { delete process.env.FONNTE_TOKEN })
  t.mock.method(console, 'error', () => {})
  t.mock.method(globalThis, 'fetch', async (_url, opsi) => Response.json({ status: !String(opsi.body).includes('6281234567892') }))
  const hasil = await kirimSemua([
    { id: 'a', nama: 'Ada', no_hp: '081234567891', pesan: 'x' },
    { id: 'b', nama: 'Budi', no_hp: '081234567892', pesan: 'x' },
    { id: 'c', nama: 'Cici', no_hp: 'tidak ada', pesan: 'x' },
  ], false)
  assert.deepEqual(hasil, { terkirim: 1, gagal: 1, dilewati: 1, daftar_gagal: [{ id: 'b', nama: 'Budi' }] })
})
