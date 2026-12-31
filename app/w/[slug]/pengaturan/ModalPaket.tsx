'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import Modal from '@/components/ui/Modal'
import { CustomSelect } from '@/components/ui/CustomSelect'
import { AreaTeks, Isian, IsianRupiah } from '@/components/ui/kontrol'
import { LABEL, TOMBOL } from '@/components/ui/gaya'
import { pesanError } from '@/lib/errors'
import { hurufKosong, labelPaket, POLA_PAKET } from '@/lib/paket'
import { MAX_RUPIAH } from '@/lib/pendaftaran'
import type { Paket, PolaPaket } from '@/types'

const KOSONG = { pola_paket: null as PolaPaket | null, nama: '', deskripsi: '', harga: null as number | null, porsi: '' }

/** Tambah paket (`awal` null) atau ubah isinya. Huruf dan jenis hanya dipilih sekali, saat paket dibuat. */
export default function ModalPaket({ awal, paket, onKotor, onClose, onSimpan }: {
  awal: Paket | null; paket: Paket[]; onKotor: (kotor: boolean) => void; onClose: () => void; onSimpan: (p: Paket) => void
}) {
  const huruf = hurufKosong(paket)
  const mula = awal ? { pola_paket: awal.pola_paket, nama: awal.nama, deskripsi: awal.deskripsi ?? '', harga: awal.harga as number | null, porsi: awal.porsi ?? '' } : KOSONG
  const [isi, setIsi] = useState(mula)
  const [kode, setKode] = useState(awal?.kode_huruf ?? huruf[0])
  const [menyimpan, setMenyimpan] = useState(false)
  const ubah = (b: Partial<typeof isi>) => setIsi((p) => ({ ...p, ...b }))
  const kotor = JSON.stringify(isi) !== JSON.stringify(mula)
  useEffect(() => { onKotor(kotor); return () => onKotor(false) }, [kotor, onKotor])
  const pola = isi.pola_paket && POLA_PAKET[isi.pola_paket]

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    if (!isi.pola_paket) { toast.error('Pilih jenis paket'); return }
    if (!isi.nama.trim()) { toast.error('Isi nama paket'); return }
    if (isi.harga === null) { toast.error('Isi harga, atau 0 bila gratis'); return }
    const { pola_paket, ...data } = isi
    setMenyimpan(true)
    try {
      const res = await fetch('/api/paket', {
        method: awal ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(awal ? { id: awal.id, ...data } : { ...data, pola_paket, kode_huruf: kode, aktif: true }),
      })
      const hasil = await res.json()
      if (!res.ok) throw new Error(hasil.error)
      toast.success(awal ? `Paket ${labelPaket(awal)} disimpan` : `Paket ${labelPaket(hasil.paket)} ditambahkan dan aktif`)
      onSimpan(hasil.paket)
    } catch (e) {
      toast.error(pesanError(e, 'Gagal menyimpan paket'))
      setMenyimpan(false)
    }
  }

  return (
    <Modal kunci lebar="max-w-lg" judul={awal ? `Ubah Paket ${labelPaket(awal)}` : 'Tambah Paket Baru'} onClose={onClose}
      keterangan={awal ? `Tipe ${awal.kode_huruf} · ${POLA_PAKET[awal.pola_paket].label}. Huruf dan jenis tidak bisa diganti.` : 'Pilih jenisnya, lalu isi nama dan harga'}
      kaki={<>
        <button type="button" onClick={onClose} className={TOMBOL.sekunder}>Batal</button>
        <button type="submit" form="form-paket" disabled={menyimpan || (isi.harga ?? 0) > MAX_RUPIAH} className={TOMBOL.utama}>{menyimpan ? 'Menyimpan...' : awal ? 'Simpan Paket' : 'Tambah Paket'}</button>
      </>}>
      <form id="form-paket" onSubmit={simpan} className="space-y-4">
        {!awal && <>
          <fieldset>
            <legend className={LABEL}>Jenis paket</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {(Object.keys(POLA_PAKET) as PolaPaket[]).map((k) => (
                <label key={k} htmlFor={`pola-${k}`} className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-body has-checked:border-primary-line has-checked:bg-primary-soft has-checked:text-primary-text has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary">
                  <input id={`pola-${k}`} type="radio" name="pola" checked={isi.pola_paket === k} onChange={() => ubah({ pola_paket: k })} className="mt-0.5 h-5 w-5 flex-shrink-0 accent-(--primary-solid)" />
                  <span className="text-xs"><span className="block text-sm font-bold">{POLA_PAKET[k].label}</span>{POLA_PAKET[k].isi}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <p className={LABEL}>Huruf paket</p>
            <CustomSelect label="Huruf paket" value={kode} onChange={setKode} options={huruf.map((h) => ({ value: h, label: `Tipe ${h}` }))} />
          </div>
        </>}
        <Isian label="Nama Tampilan" required maxLength={60} placeholder="Mis. Sapi Limousin" value={isi.nama} onChange={(e) => ubah({ nama: e.target.value })} />
        <Isian label="Keterangan Singkat (opsional)" maxLength={120} placeholder="Mis. 1 sapi untuk 7 orang" value={isi.deskripsi} onChange={(e) => ubah({ deskripsi: e.target.value })} />
        <IsianRupiah label={`${pola ? pola.harga : 'Harga'} (Rp)`} nilai={isi.harga} onUbah={(harga) => ubah({ harga })}
          petunjuk={awal ? 'Isi 0 bila gratis. Pendaftaran yang sudah masuk tetap memakai harga saat mendaftar.' : 'Isi 0 bila gratis.'} />
        <AreaTeks label="Jatah Daging (opsional)" maxLength={200} placeholder="Mis. 2 kg daging + 5 kantong" value={isi.porsi} onChange={(e) => ubah({ porsi: e.target.value })} />
      </form>
    </Modal>
  )
}
