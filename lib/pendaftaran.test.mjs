import './uji-alias.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'

const { bacaRupiah, jenisGambar, labelRombongan, nomorRekening, rincianTagihan, ringkasNama, rupiah, totalTagihan } = await import('./pendaftaran.ts')
const { hitungBayar, susunRekap } = await import('./rekap.ts')

test('nominal rupiah dari berbagai tulisan', () => {
  for (const t of ['3500000', '3.500.000', 'Rp 3.500.000', 'Rp3.500.000,00']) assert.equal(bacaRupiah(t), 3_500_000, t)
  assert.equal(bacaRupiah('3.50'), 350) // satu digit dihapus dari "3.500"
  assert.equal(bacaRupiah(''), null)
  assert.equal(bacaRupiah('Rp'), null)
  assert.equal(rupiah(3_500_000), 'Rp 3.500.000')
})

test('tagihan rombongan: per orang, flat per sapi titipan, per kambing', () => {
  const p = { harga_sapi_a: 3_500_000, harga_sapi_b: 1_000_000, harga_kambing: 100_000 }
  assert.equal(totalTagihan(p, 'SAPI_A', 4), 14_000_000)
  assert.equal(totalTagihan(p, 'SAPI_B', 7), 1_000_000)
  assert.equal(totalTagihan(p, 'KAMBING', 3), 300_000)
  assert.equal(totalTagihan({ ...p, harga_sapi_b: null }, 'SAPI_B', 7), null) // belum diatur bukan berarti gratis
  assert.equal(rincianTagihan(p, 'SAPI_A', 4), '4 orang × Rp 3.500.000 = Rp 14.000.000')
  assert.equal(rincianTagihan(p, 'SAPI_B', 7), '1 ekor sapi titipan (7 nama) · Biaya pemotongan = Rp 1.000.000')
  assert.equal(rincianTagihan(p, 'KAMBING', 2), '2 ekor kambing × Rp 100.000 = Rp 200.000')
  assert.equal(rincianTagihan({ ...p, harga_kambing: 0 }, 'KAMBING', 1), '1 ekor kambing · tanpa biaya')
})

test('ringkasan rombongan untuk antrean', () => {
  assert.equal(ringkasNama(['Ali']), 'Ali')
  assert.equal(ringkasNama(['Ali', 'Budi', 'Cici']), 'Ali (+2 lainnya)')
  assert.equal(labelRombongan('SAPI_A', 4, true), 'Sapi Tipe A · 4 Orang')
  assert.equal(labelRombongan('SAPI_B', 7, true), 'Penitipan Sapi · 7 Nama')
  assert.equal(labelRombongan('KAMBING', 2, true), 'Penitipan Kambing · 2 Ekor')
})

test('nomor rekening diambil dari teks bebas, per baris', () => {
  assert.deepEqual(nomorRekening('BSI 7123456789 a.n. DKM\nBCA 123-456-7890 (cabang 12)'), ['7123456789', '1234567890'])
  assert.deepEqual(nomorRekening('Bayar tunai ke bendahara, 2026'), [])
  assert.deepEqual(nomorRekening(null), [])
})

test('jenis gambar dibaca dari isi berkas', () => {
  const b = (...n) => new Uint8Array([...n, 0, 0, 0, 0])
  const t = (s) => new TextEncoder().encode(s)
  assert.equal(jenisGambar(b(0xff, 0xd8, 0xff, 0xe0)), 'image/jpeg')
  assert.equal(jenisGambar(b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)), 'image/png')
  assert.equal(jenisGambar(t('RIFF0000WEBPVP8 ')), 'image/webp')
  for (const palsu of ['<svg xmlns="http://www.w3.org/2000/svg"/>', '<!doctype html>', '%PDF-1.7', 'MZ', 'GIF89a', 'RIFF0000WAVE', ''])
    assert.equal(jenisGambar(t(palsu)), null, palsu)
})

const orang = (isi) => ({
  id_hewan: 'h1', kode_jamaah: 'SAPI-A01-1', nama_lengkap: '=1+1', atas_nama: null, no_hp: '0812', alamat_lengkap: null, metode_ambil: 'DIANTAR',
  catatan_khusus: null, nominal_tagihan: 3000, nominal_terbayar: 0, status_bayar: 'BELUM_BAYAR', diverifikasi_oleh: null, diverifikasi_pada: null,
  status_antar: 'BELUM_DIANTAR', waktu_antar: null, diantar_oleh: null, ...isi,
})

test('sisa tagihan tidak ditutup oleh kelebihan bayar orang lain', () => {
  const b = hitungBayar([orang({ nominal_terbayar: 5000, status_bayar: 'LUNAS' }), orang({ nominal_terbayar: 1000, status_bayar: 'DP' }), orang({})])
  assert.deepEqual(b, { tagihan: 9000, terbayar: 6000, sisa: 5000, LUNAS: 1, DP: 1, BELUM_BAYAR: 1 })
})

test('rekap memuat pembayaran, hewan, dan pengantaran', () => {
  const r = susunRekap({
    masjid: 'Al-Ikhlas', periode: 'Qurban 2027', dibuat: '-', hewan: [{ id: 'h1', kode_resi: 'SAPI-A01', jenis_hewan: 'SAPI', status: 'SELESAI' }],
    jamaah: [orang({ status_antar: 'SUDAH_DIANTAR' }), orang({ metode_ambil: 'DISEDEKAHKAN' })],
  })
  const nilai = (label) => r.Ringkasan.find((b) => b[0] === label)?.[1]
  assert.equal(nilai('Total tagihan'), 6000)
  assert.equal(nilai('Siap Distribusi'), 1)
  assert.equal(nilai('Sudah Diterima'), 1)
  assert.equal(r.Jamaah.length, 3)
  assert.ok(r.Jamaah.every((b) => b.length === 16))
  assert.deepEqual(r.Hewan[1].slice(0, 6), ['SAPI-A01', 'Sapi', 'Siap Distribusi', 2, 6000, 0])
})
