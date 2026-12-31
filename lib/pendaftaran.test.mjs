import './uji-alias.mjs'
import { P, PAKET } from './uji-paket.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'

const { bacaRupiah, galatBayar, galatTransfer, jatahDaging, jenisGambar, jumlahPenanggung, labelRombongan, MAX_RUPIAH, nominalAwal, nomorRekening, rincianTagihan, ringkasNama, rupiah, tagihanTersimpan, totalTagihan } = await import('./pendaftaran.ts')
const { hurufKosong, labelPaket, namaPaket, paketTampil } = await import('./paket.ts')
const { hitungBayar, susunRekap } = await import('./rekap.ts')

test('jatah daging per paket, satuannya tidak digandakan', () => {
  const j = (p, porsi) => jatahDaging({ ...p, porsi })
  assert.equal(j(P.A, '2 kg daging + 5 kantong'), '2 kg daging + 5 kantong / pengqurban')
  assert.equal(j(P.F, '2 kg daging'), '2 kg daging / pengqurban')
  assert.equal(j(P.G, '1/3 bagian daging'), '1/3 bagian daging / ekor')
  assert.equal(j(P.A, '2 kg per 1/7 sapi'), '2 kg per 1/7 sapi')
  assert.equal(j(P.A, ' '), null)
  assert.equal(j(P.C, null), null)
})

test('nominal rupiah dari berbagai tulisan', () => {
  for (const t of ['3500000', '3.500.000', 'Rp 3.500.000', 'Rp3.500.000,00']) assert.equal(bacaRupiah(t), 3_500_000, t)
  assert.equal(bacaRupiah('3.50'), 350) // satu digit dihapus dari "3.500"
  assert.equal(bacaRupiah(''), null)
  assert.equal(bacaRupiah('Rp'), null)
  assert.equal(rupiah(3_500_000), 'Rp 3.500.000')
})

test('nominal kebesaran berhenti di 10 digit dan selalu ditolak', () => {
  assert.equal(bacaRupiah('7.000.000.000.000'), 7_000_000_000)
  assert.equal(bacaRupiah('0007'), 7)
  for (const s of ['LUNAS', 'DP', 'BELUM_BAYAR']) assert.match(galatBayar(s, bacaRupiah('7.000.000.000.000'), 7_000_000), /Maksimal Rp 999\.999\.999/)
  assert.match(galatTransfer(7_000_000_000, null), /Maksimal/)
  assert.equal(galatTransfer(MAX_RUPIAH, null), null)
})

test('nominal harus cocok dengan status bayar', () => {
  const T = 7_000_000
  for (const [status, nominal, total, pola] of [
    ['LUNAS', T, T, null], ['LUNAS', 70_000_000, T, /melebihi total tagihan \(maks\. Rp 7\.000\.000\)/], ['LUNAS', T - 1, T, /Pilih DP/], ['LUNAS', null, T, /Pilih DP/],
    ['DP', 1, T, null], ['DP', T - 1, T, null], ['DP', 0, T, /lebih dari Rp 0/], ['DP', T, T, /Ubah status ke Lunas/], ['DP', 70_000_000, T, /Ubah status ke Lunas/],
    ['BELUM_BAYAR', 0, T, null], ['BELUM_BAYAR', 1, T, /Belum Bayar/],
    ['LUNAS', 0, 0, null], ['LUNAS', 1, 0, /Rp 0/], ['DP', 1, 0, /Rp 0/],
    ['LUNAS', 5, null, null], ['LUNAS', 0, null, /benar-benar diterima/], ['DP', 5, null, null], // harga belum diatur
  ]) {
    const pesan = galatBayar(status, nominal, total)
    if (pola) assert.match(pesan ?? '', pola, `${status} ${nominal}/${total}`)
    else assert.equal(pesan, null, `${status} ${nominal}/${total}`)
  }
  assert.match(galatTransfer(70_000_000, T), /melebihi total tagihan/)
  assert.match(galatTransfer(null, T), /Isi nominal/)
  assert.equal(galatTransfer(T, T), null)
})

test('DP rombongan: bagian nama pertama tidak pernah mencapai tagihannya', () => {
  // Pembagian yang sama dengan setujui_pendaftaran(): rata, sisanya ke nama pertama
  for (const nama of [2, 3, 4, 7]) for (let dp = 1; dp < nama * 10; dp++) {
    const pertama = Math.floor(dp / nama) + dp % nama
    assert.equal(galatBayar('DP', dp, nama * 10, nama) === null, pertama < 10, `${dp}/${nama}`)
  }
})

test('nominal awal saat status bayar dipilih', () => {
  assert.equal(nominalAwal('LUNAS', 7_000_000, 0), 7_000_000)
  assert.equal(nominalAwal('BELUM_BAYAR', 7_000_000, 5), 0)
  assert.equal(nominalAwal('DP', 7_000_000, 2_000_000), 2_000_000)
  assert.equal(nominalAwal('DP', 7_000_000, 7_000_000), null)
  assert.equal(nominalAwal('LUNAS', null, 5), 5)
})

test('tagihan rombongan: per orang, flat per sapi titipan, per kambing', () => {
  assert.equal(totalTagihan(P.A, 4), 14_000_000)
  assert.equal(totalTagihan(P.E, 7), 35_000_000)
  assert.equal(totalTagihan(P.B, 7), 1_000_000)
  assert.equal(totalTagihan(P.F, 2), 1_500_000)
  assert.equal(totalTagihan(P.D, 3), 300_000) // baris lama boleh lebih dari satu kambing
  assert.deepEqual([P.E, P.F, P.G].map((p) => jumlahPenanggung(p, 3)), [3, 1, 3])
  assert.equal(rincianTagihan(P.A, 4), '4 orang × Rp 3.500.000 = Rp 14.000.000')
  assert.equal(rincianTagihan(P.B, 7), '1 ekor sapi titipan (7 nama) · Biaya pemotongan = Rp 1.000.000')
  assert.equal(rincianTagihan(P.D, 2), '2 ekor kambing × Rp 100.000 = Rp 200.000')
  assert.equal(rincianTagihan({ ...P.D, harga: 0 }, 1), '1 ekor kambing · tanpa biaya')
})

test('label, huruf kosong, dan paket yang tampil', () => {
  assert.deepEqual([P.E, P.G].map(labelPaket), ['Sapi E', 'Kambing G'])
  assert.equal(namaPaket(P.A), 'Tipe A — Sapi Paket Masjid')
  assert.deepEqual(hurufKosong(PAKET).slice(0, 2), ['H', 'I'])
  assert.equal(hurufKosong([P.A, P.C])[0], 'B')
  const mati = PAKET.map((p) => ({ ...p, aktif: p.kode_huruf === 'A' }))
  assert.deepEqual(paketTampil(mati, [{ id_paket: 'id-F' }]).map((p) => p.kode_huruf), ['A', 'F']) // yang mati tetap tampil selama punya hewan
})

test('ringkasan rombongan untuk antrean', () => {
  assert.equal(ringkasNama(['Ali']), 'Ali')
  assert.equal(ringkasNama(['Ali', 'Budi', 'Cici']), 'Ali (+2 lainnya)')
  assert.equal(labelRombongan({ jenis_pilihan: 'SAPI_E', kode_paket_snapshot: 'E', jumlah_slot: 4 }), 'Tipe E · 4 Orang')
  assert.equal(labelRombongan({ jenis_pilihan: 'KAMBING_D', kode_paket_snapshot: 'D', jumlah_slot: 2 }), 'Tipe D · 2 Ekor')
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
    masjid: 'Al-Ikhlas', periode: 'Qurban 2027', dibuat: '-', paket: PAKET, hewan: [{ id: 'h1', kode_resi: 'SAPI-E01', id_paket: 'id-E', jenis_hewan: 'SAPI', status: 'SELESAI', kode_publik: 'ABCD-2345-EFGH' }],
    jamaah: [orang({ status_antar: 'SUDAH_DIANTAR', kode_lacak: 'DFT-AAAA-BBBB' }), orang({ metode_ambil: 'DISEDEKAHKAN' })],
  })
  const nilai = (label) => r.Ringkasan.find((b) => b[0] === label)?.[1]
  assert.equal(nilai('Total tagihan'), 6000)
  assert.equal(nilai('Siap Distribusi'), 1)
  assert.equal(nilai('Sudah Diterima'), 1)
  assert.equal(r.Jamaah.length, 3)
  assert.ok(r.Jamaah.every((b) => b.length === 18))
  assert.deepEqual(r.Jamaah.map((b) => b[3]), ['Kode Lacak', 'DFT-AAAA-BBBB', 'ABCD-2345-EFGH'])
  assert.deepEqual(r.Jamaah.map((b) => b[1]), ['Paket', 'Tipe E — Sapi Limousin', 'Tipe E — Sapi Limousin'])
  assert.deepEqual(r.Hewan[1].slice(0, 7), ['SAPI-E01', 'Tipe E — Sapi Limousin', 'Sapi', 'Siap Distribusi', 2, 6000, 0])
})

test('isian yang diawali tanda rumus diberi petik di rekap', () => {
  const jamaah = ['=1+1', '+62812', '-5', '@SUM(A1)', '\t=1', '\r=1', 'Budi = Ani', 'O\'Neil'].map((nama_lengkap) => orang({ nama_lengkap }))
  const r = susunRekap({ masjid: '=cmd', periode: 'Q', dibuat: '-', paket: PAKET, hewan: [], jamaah })
  assert.deepEqual(r.Jamaah.slice(1).map((b) => b[4]), ["'=1+1", "'+62812", "'-5", "'@SUM(A1)", "'\t=1", "'\r=1", 'Budi = Ani', "O'Neil"])
  assert.equal(r.Ringkasan[0][1], "'=cmd")
  assert.equal(r.Jamaah[1][10], 3000) // angka tetap angka
})

test('tagihan pendaftaran memakai harga saat mendaftar', () => {
  const t = (p, total_tagihan_snapshot) => tagihanTersimpan(p, { jumlah_slot: 3, total_tagihan_snapshot })
  assert.equal(t(P.A, 12000), 12000)
  assert.equal(t(P.A, 0), 0)
  assert.equal(t(P.A, null), 10_500_000)
  assert.equal(t({ ...P.A, harga: 0 }, null), null)
})
