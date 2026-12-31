'use client'

import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { useRouter } from 'next/navigation'
import { Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { CustomSelect } from '@/components/ui/CustomSelect'
import { Isian, PilihSatu } from '@/components/ui/kontrol'
import { INPUT, KARTU, LABEL, TOMBOL, TOMBOL_IKON } from '@/components/ui/gaya'
import { pesanError } from '@/lib/errors'
import { KODE_BAWAAN, MAKS_ITEM } from '@/lib/permintaan'
import type { AturanPermintaan, ItemPermintaan } from '@/types'
import { Saklar } from './PendaftaranOnline'

const BERLAKU: { value: ItemPermintaan['berlaku_untuk']; label: string }[] = [
  { value: 'SEMUA', label: 'Semua' }, { value: 'SAPI', label: 'Sapi' }, { value: 'KAMBING', label: 'Kambing' },
]
const BATAS = [{ key: '0', label: 'Nonaktif' }, { key: '1', label: '1' }, { key: '2', label: '2' }, { key: '3', label: '3' }, { key: 'bebas', label: 'Bebas' }]
const kunciBatas = (n: number | null) => n === null ? 'bebas' : String(n)
const JENIS_ITEM = { kuota: 'Bagian Hewan (Berkuota)', bebas: 'Aktivitas & Pengolahan (Tanpa Kuota)' }
const ITEM_BARU = { label: '', punya_kuota: true, kuota: '1', berlaku_untuk: 'SEMUA' as ItemPermintaan['berlaku_untuk'] }

const kodeDariNama = (nama: string) => nama.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 50)
const kuotaSah = (teks: string) => { const n = Number(teks); return Number.isInteger(n) && n >= 1 && n <= 20 ? n : null }

/** Aturan dan daftar chip permintaan di formulir publik. Setiap perubahan langsung tersimpan. */
export default function KatalogPermintaan({ awal, onKotor }: { awal: AturanPermintaan; onKotor: (kotor: boolean) => void }) {
  const router = useRouter()
  const [aturan, setAturan] = useState<AturanPermintaan>({
    permintaan_aktif: awal.permintaan_aktif, maks_permintaan_sapi: awal.maks_permintaan_sapi,
    maks_permintaan_kambing: awal.maks_permintaan_kambing, katalog_permintaan: awal.katalog_permintaan,
  })
  const [proses, setProses] = useState<string | null>(null) // kunci kontrol yang sedang disimpan
  const [baru, setBaru] = useState<typeof ITEM_BARU | null>(null)
  const { permintaan_aktif: aktif, katalog_permintaan: katalog } = aturan
  const adaKetikan = !!baru?.label.trim()
  useEffect(() => { onKotor(adaKetikan); return () => onKotor(false) }, [adaKetikan, onKotor])

  // Tampil lebih dulu, dikembalikan bila server menolak. Semua kontrol terkunci selama proses supaya katalog tidak saling menimpa.
  async function simpan(kunci: string, isi: Partial<AturanPermintaan>, pesan: string, tombol?: HTMLElement): Promise<boolean> {
    if (proses) return false
    const sebelum = aturan
    setAturan((p) => ({ ...p, ...isi }))
    setProses(kunci)
    try {
      const res = await fetch('/api/workspace', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(isi) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast.success(pesan)
      router.refresh()
      return true
    } catch (e) {
      setAturan(sebelum)
      toast.error(`Perubahan dibatalkan. ${pesanError(e, 'Gagal menyimpan pengaturan')}`)
      return false
    } finally {
      flushSync(() => setProses(null))
      if (document.activeElement === document.body) tombol?.focus({ preventScroll: true })
    }
  }
  const ubahItem = (item: ItemPermintaan, isi: Partial<ItemPermintaan>, pesan: string, tombol?: HTMLElement) =>
    simpan(item.kode, { katalog_permintaan: katalog.map((i) => i.kode === item.kode ? { ...i, ...isi } : i) }, pesan, tombol)

  function simpanKuota(item: ItemPermintaan, input: HTMLInputElement) {
    const kuota = kuotaSah(input.value)
    if (kuota === item.kuota_per_hewan) return
    if (kuota === null || proses) {
      input.value = String(item.kuota_per_hewan)
      toast.error(proses ? 'Tunggu perubahan sebelumnya selesai disimpan.' : 'Isi kuota 1 sampai 20.')
      return
    }
    void ubahItem(item, { kuota_per_hewan: kuota }, `Kuota ${item.label} menjadi ${kuota} per hewan`)
  }

  async function tambah(e: React.FormEvent) {
    e.preventDefault()
    if (!baru) return
    const label = baru.label.trim()
    const kode = kodeDariNama(label)
    const kuota = baru.punya_kuota ? kuotaSah(baru.kuota) : null
    if (!kode) { toast.error('Isi nama pilihan'); return }
    if (katalog.some((i) => i.kode === kode)) { toast.error(`Pilihan "${label}" sudah ada`); return }
    if (baru.punya_kuota && kuota === null) { toast.error('Isi kuota 1 sampai 20'); return }
    const item: ItemPermintaan = { kode, label, aktif: true, punya_kuota: baru.punya_kuota, kuota_per_hewan: kuota, berlaku_untuk: baru.berlaku_untuk }
    if (await simpan('tambah', { katalog_permintaan: [...katalog, item] }, `Pilihan ${label} ditambahkan`)) setBaru(null)
  }

  return (
    <section aria-labelledby="judul-permintaan" className={`${KARTU} p-4`}>
      <h2 id="judul-permintaan" className="text-sm font-semibold text-body">Aturan &amp; Katalog Permintaan Khusus</h2>
      <p className="mb-3 mt-0.5 text-sm text-muted">Pilihan yang bisa diminta pendaftar untuk tiap nama. Setiap perubahan langsung tersimpan.</p>
      <Saklar utama label="Izinkan Permintaan Khusus" aktif={aktif} teks={['Diizinkan', 'Dimatikan']} terkunci={proses !== null} proses={proses === 'utama'}
        onUbah={(b) => simpan('utama', { permintaan_aktif: !aktif }, aktif ? 'Permintaan khusus dimatikan' : 'Permintaan khusus diizinkan', b)} />

      {/* Saat redup semua teks memakai warna paling tegas, supaya tetap di atas 4,5:1 */}
      <div className={`mt-4 space-y-4 transition-opacity duration-150 motion-reduce:transition-none ${aktif ? '' : 'opacity-65 [&_*]:text-heading!'}`}>
        <div className="space-y-3">
          <div className="grid gap-3 lg:grid-cols-2">
            <PilihSatu label="Maks. bagian terbatas per orang, Sapi" nilai={kunciBatas(aturan.maks_permintaan_sapi)} pilihan={BATAS}
              onPilih={(v) => simpan('sapi', { maks_permintaan_sapi: v === 'bebas' ? null : Number(v) }, 'Batas permintaan sapi disimpan')} />
            <PilihSatu label="Maks. bagian terbatas per orang, Kambing" nilai={kunciBatas(aturan.maks_permintaan_kambing)} pilihan={BATAS.filter((b) => b.key !== '3')}
              onPilih={(v) => simpan('kambing', { maks_permintaan_kambing: v === 'bebas' ? null : Number(v) }, 'Batas permintaan kambing disimpan')} />
          </div>
          <p className="text-xs text-muted">Bagian terbatas adalah pilihan yang punya kuota. Nonaktif berarti jenis hewan itu tidak menerima permintaan sama sekali.</p>
        </div>

        <ul aria-label="Katalog pilihan" className="grid gap-2 lg:grid-cols-2">
          {katalog.map((i) => (
            <li key={i.kode} className="min-w-0 rounded-xl border border-line p-2">
              <Saklar label={i.label} aktif={i.aktif} teks={['Aktif', 'Mati']} netral={!aktif} terkunci={proses !== null} proses={proses === i.kode}
                onUbah={(b) => ubahItem(i, { aktif: !i.aktif }, `${i.label} ${i.aktif ? 'dimatikan' : 'diaktifkan'}`, b)} />
              <p className="mt-1 text-xs text-muted">{i.punya_kuota ? JENIS_ITEM.kuota : JENIS_ITEM.bebas}</p>
              <div className="mt-2 flex items-center gap-2">
                {i.punya_kuota && (
                  <label className="flex flex-shrink-0 items-center gap-2 text-xs font-semibold text-body">Kuota/Hewan
                    <input key={i.kuota_per_hewan} type="number" inputMode="numeric" min={1} max={20} defaultValue={i.kuota_per_hewan ?? 1} aria-label={`Kuota ${i.label} per hewan`}
                      onBlur={(e) => simpanKuota(i, e.currentTarget)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} className={`${INPUT} min-h-11 w-16! px-2 text-center`} />
                  </label>
                )}
                <div className="ml-auto min-w-0 max-w-36 flex-1">
                  <CustomSelect label={`${i.label} berlaku untuk`} value={i.berlaku_untuk} options={BERLAKU}
                    onChange={(v) => { if (v !== i.berlaku_untuk) void ubahItem(i, { berlaku_untuk: v as ItemPermintaan['berlaku_untuk'] }, `${i.label}: ${BERLAKU.find((b) => b.value === v)!.label}`) }} />
                </div>
                {!KODE_BAWAAN.includes(i.kode) && (
                  <button type="button" aria-label={`Hapus pilihan ${i.label}`} disabled={proses !== null} className={`${TOMBOL_IKON} text-gagal`}
                    onClick={() => simpan(i.kode, { katalog_permintaan: katalog.filter((x) => x.kode !== i.kode) }, `Pilihan ${i.label} dihapus`)}><Trash2 size={16} aria-hidden /></button>
                )}
              </div>
            </li>
          ))}
        </ul>

        {baru ? (
          <form onSubmit={tambah} aria-label="Pilihan baru" className="space-y-3 rounded-xl border border-primary-line p-3">
            <Isian label="Nama Pilihan" maxLength={100} placeholder="Kulit Utuh" autoFocus value={baru.label} onChange={(e) => setBaru({ ...baru, label: e.target.value })} />
            <PilihSatu label="Jenis Pilihan" nilai={baru.punya_kuota ? 'kuota' : 'bebas'} onPilih={(v) => setBaru({ ...baru, punya_kuota: v === 'kuota' })}
              pilihan={[{ key: 'kuota', label: JENIS_ITEM.kuota }, { key: 'bebas', label: JENIS_ITEM.bebas }]} />
            <div className="grid grid-cols-2 gap-3">
              {baru.punya_kuota && <Isian label="Kuota per Hewan" type="number" inputMode="numeric" min={1} max={20} value={baru.kuota} onChange={(e) => setBaru({ ...baru, kuota: e.target.value })} />}
              <div>
                <p className={LABEL}>Berlaku untuk</p>
                <CustomSelect label="Berlaku untuk" value={baru.berlaku_untuk} options={BERLAKU} onChange={(v) => setBaru({ ...baru, berlaku_untuk: v as ItemPermintaan['berlaku_untuk'] })} />
              </div>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setBaru(null)} className={TOMBOL.sekunder}>Batal</button>
              <button type="submit" disabled={proses !== null} className={`${TOMBOL.utama} flex-1 text-white! sm:flex-none`}>{proses === 'tambah' ? 'Menyimpan...' : 'Simpan Pilihan'}</button>
            </div>
          </form>
        ) : katalog.length < MAKS_ITEM && (
          <button type="button" onClick={() => setBaru(ITEM_BARU)} className={`${TOMBOL.sekunder} w-full border-dashed sm:w-auto`}><Plus size={16} aria-hidden /> Tambah Pilihan Chip</button>
        )}
      </div>
      {!aktif && <p className="mt-3 text-xs text-muted">Pengaturan tersimpan, tetapi pilihan permintaan tidak tampil ke pendaftar. Permintaan yang sudah tercatat tetap berlaku.</p>}
    </section>
  )
}
