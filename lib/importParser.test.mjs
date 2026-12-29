import './uji-alias.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'

const { detectAndParse, pisahkanDuplikat, rapikanHp } = await import('./importParser.ts')
const semua = (r) => r.kelompokList.flatMap((k) => k.jamaahList)

test('HP dan alamat terbaca dari berbagai tulisan judul kolom', () => {
  const judul = [
    ['Nama pendaftar', 'Alamat lengkap', 'Nomor HP pendaftar', 'Nama Peng-Qurban TIPE C (Penitipan Kambing)'],
    ['Nama Pendaftar', 'Alamat Lengkap', 'Nomor HP Pendaftar', 'NAMA PENG-QURBAN TIPE C'],
    ['NAMA PENDAFTAR ', ' alamat  lengkap ', 'No. WA aktif', 'Nama Peng-Qurban  TIPE C '],
    ['Nama Lengkap Pendaftar', 'Alamat', 'no.hp', 'Nama Pengqurban Tipe C'],
    ['Nama Pendaftar', 'Alamat rumah', 'Nomor WhatsApp', 'Nama Pengurban Tipe C'],
  ]
  for (const [nama, alamat, hp, tipe] of judul) {
    const r = detectAndParse([{ 'Alamat Email': 'a@b.c', [nama]: 'Budi', [alamat]: 'Jl. A', [hp]: '0812-3456-7890', [tipe]: 'Siti' }])
    assert.deepEqual(semua(r), [{ nama_lengkap: 'Siti', no_hp: '081234567890', alamat_lengkap: 'Jl. A' }], hp)
    assert.equal(r.kelompokList[0].pendaftarNama, 'Budi')
  }
})

test('template sederhana dan kolom yang kosong di baris pertama', () => {
  const r = detectAndParse([
    { TIPE: 'KAMBING', 'NAMA ': 'Budi', 'No. WA aktif ': 81234567890 },
    { TIPE: 'KAMBING', 'NAMA ': 'Ani', 'Alamat Pendaftar': 'Jl. B' },
  ])
  assert.deepEqual(semua(r).map((j) => [j.nama_lengkap, j.no_hp, j.alamat_lengkap]),
    [['Budi', '081234567890', undefined], ['Ani', undefined, 'Jl. B']])
})

test('nomor HP yang bermasalah diperingatkan, bukan dibuang', () => {
  for (const hp of ['+62 812-3456-7890', '81234567890', '0812 3456 7890', 'WA 081234567890 (istri)'])
    assert.deepEqual(rapikanHp(hp), { hp: '081234567890' }, hp)
  assert.deepEqual(rapikanHp('0812 0856 7890'), { hp: '081208567890' })
  assert.deepEqual(rapikanHp(' - '), { hp: '' })
  for (const hp of ['081234567890 / 081298765432', '081234567890 081298765432', '081234567890 atau +62 812 9876 5432']) {
    const r = rapikanHp(hp)
    assert.equal(r.hp, '081234567890', hp)
    assert.match(r.masalah, /2 nomor/)
  }
  assert.equal(rapikanHp('tidak ada').hp, '')
  assert.match(rapikanHp('tidak ada').masalah, /bukan nomor HP/)
  assert.equal(rapikanHp('0812345').hp, '0812345')
  assert.ok(rapikanHp('0812345').masalah)
  assert.equal(detectAndParse([{ Tipe: 'KAMBING', Nama: 'Budi', HP: 'tidak ada' }]).peringatan.length, 1)
})

const orang = (nama, hp = '081234567890') => ({ nama_lengkap: nama, no_hp: hp })
const sapi = (tipe, ...nama) => ({ tipe, jamaahList: nama.map((n) => orang(n)) })
const daftar = (list) => list.flatMap((k) => k.jamaahList.map((j) => ({ ...j, tipe: k.tipe })))

test('unggah ulang berkas yang sama tidak menambah apa pun', () => {
  const berkas = [sapi('SAPI-A', 'A', 'B', 'C'), sapi('SAPI-B', 'A', 'A', 'A'), sapi('KAMBING', 'A')]
  const pertama = pisahkanDuplikat(berkas, [])
  assert.deepEqual(pertama.baru, berkas)
  assert.match(pertama.peringatan[0], /A .*tercantum 5 kali/)

  const lama = daftar(berkas).map((j) => ({ ...j, nama_lengkap: ` ${j.nama_lengkap.toLowerCase()} `, no_hp: '+62 812-3456-7890' }))
  const ulang = pisahkanDuplikat(berkas, lama)
  assert.equal(ulang.baru.length, 0)
  assert.equal(ulang.dilewati.length, 7)
})

test('hanya jamaah baru yang diimpor dari berkas yang ditambah', () => {
  const r = pisahkanDuplikat([sapi('SAPI-A', 'A', 'B', 'X'), sapi('SAPI-A', 'C', 'Y')], daftar([sapi('SAPI-A', 'A', 'B', 'C')]))
  assert.deepEqual(r.baru.map((k) => k.jamaahList.map((j) => j.nama_lengkap)), [['X', 'Y']])
  // Bagian kedua untuk orang yang sama di jenis lain sah, jadi hanya diperingatkan
  const lain = pisahkanDuplikat([sapi('KAMBING', 'A')], daftar([sapi('SAPI-A', 'A')]))
  assert.equal(lain.baru.length, 1)
  assert.match(lain.peringatan[0], /sudah terdaftar di hewan lain/)
  // HP berbeda berarti orang berbeda
  assert.equal(pisahkanDuplikat([sapi('KAMBING', 'A')], [{ ...orang('A', '0899999999'), tipe: 'KAMBING' }]).baru.length, 1)
  assert.match(pisahkanDuplikat([sapi('KAMBING', 'A')], [{ ...orang('A', null), tipe: 'KAMBING' }]).peringatan[0], /tanpa nomor HP/)
  // Sapi B keluarga yang sudah ada tidak dibuat dua kali; anggota barunya disebut
  const b = pisahkanDuplikat([sapi('SAPI-B', 'A', 'Z')], daftar([sapi('SAPI-B', 'A')]))
  assert.equal(b.baru.length, 0)
  assert.match(b.peringatan.join(), /Z .*belum/)
})
