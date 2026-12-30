import test from 'node:test'
import assert from 'node:assert/strict'
import { PESAN_INTERNET_PUTUS, pesanError } from './errors.ts'

test('fetch gagal di Chrome, Firefox, dan Safari diterjemahkan', () => {
  for (const pesan of ['Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed'])
    assert.equal(pesanError(new TypeError(pesan), 'x'), PESAN_INTERNET_PUTUS)
})

test('pesan dari API dipakai apa adanya, galat parser tidak', () => {
  assert.equal(pesanError(new Error('Slot penuh'), 'x'), 'Slot penuh')
  assert.equal(pesanError(new Error(''), 'x'), 'x')
  assert.equal(pesanError(new SyntaxError('Unexpected token <'), 'Gagal menyimpan'), 'Gagal menyimpan')
})
