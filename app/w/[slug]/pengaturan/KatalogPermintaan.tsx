'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useRouter } from 'next/navigation'
import { ArrowDownUp, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { CustomSelect } from '@/components/ui/CustomSelect'
import Modal from '@/components/ui/Modal'
import { Isian, PilihSatu } from '@/components/ui/kontrol'
import { INPUT, KARTU, LABEL, TOMBOL, TOMBOL_IKON } from '@/components/ui/gaya'
import { pesanError } from '@/lib/errors'
import { KODE_BAWAAN, MAKS_ITEM } from '@/lib/permintaan'
import type { AturanPermintaan, ItemPermintaan, JenisHewan } from '@/types'
import { Saklar } from './PendaftaranOnline'

const BERLAKU: { value: ItemPermintaan['berlaku_untuk']; label: string }[] = [
  { value: 'SEMUA', label: 'Semua' }, { value: 'SAPI', label: 'Sapi' }, { value: 'KAMBING', label: 'Kambing' },
]
const BATAS = [{ key: '0', label: 'Tidak diizinkan' }, { key: '1', label: '1' }, { key: '2', label: '2' }, { key: '3', label: '3' }, { key: 'bebas', label: 'Bebas' }]
const kunciBatas = (n: number | null) => n === null ? 'bebas' : String(n)
/** Dua panel, dengan nama dan urutan yang sama seperti di layar pendaftar. */
const PANEL = [
  { berkuota: true, judul: 'Bagian Hewan (Berkuota)', keterangan: 'Jumlahnya terbatas di tiap hewan, jadi bisa masuk Daftar Tunggu.', tambah: 'Tambah Bagian Hewan', contoh: 'Kulit Utuh', pindah: 'Ubah ke Aktivitas' },
  { berkuota: false, judul: 'Aktivitas & Pengolahan (Tanpa Kuota)', keterangan: 'Tidak dibatasi jumlahnya dan tidak pernah antre.', tambah: 'Tambah Aktivitas / Pengolahan', contoh: 'Potong Kecil', pindah: 'Ubah ke Bagian Hewan' },
]
type Panel = (typeof PANEL)[number]

const kodeDariNama = (nama: string) => nama.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 50)
const kuotaSah = (teks: string) => { const n = Number(teks); return Number.isInteger(n) && n >= 1 && n <= 20 ? n : null }

/** Form tambah di bawah daftarnya sendiri, jadi jenis item baru mengikuti panelnya. */
function TambahItem({ panel, katalog, terkunci, proses, onSimpan, onKotor }: {
  panel: Panel; katalog: ItemPermintaan[]; terkunci: boolean; proses: boolean; onSimpan: (item: ItemPermintaan) => Promise<boolean>; onKotor: (judul: string, kotor: boolean) => void
}) {
  const [buka, setBuka] = useState(false)
  const [nama, setNama] = useState('')
  const [kuota, setKuota] = useState('1')
  const [berlaku, setBerlaku] = useState<ItemPermintaan['berlaku_untuk']>('SEMUA')
  const kotor = buka && !!nama.trim()
  useEffect(() => { onKotor(panel.judul, kotor); return () => onKotor(panel.judul, false) }, [panel.judul, kotor, onKotor])

  function tutup() { setBuka(false); setNama(''); setKuota('1'); setBerlaku('SEMUA') }
  async function tambah(e: React.FormEvent) {
    e.preventDefault()
    const label = nama.trim()
    const kode = kodeDariNama(label)
    const kuota_per_hewan = panel.berkuota ? kuotaSah(kuota) : null
    if (!kode) { toast.error('Isi nama pilihan'); return }
    if (katalog.some((i) => i.kode === kode)) { toast.error(`Pilihan "${label}" sudah ada`); return }
    if (panel.berkuota && kuota_per_hewan === null) { toast.error('Isi kuota 1 sampai 20'); return }
    if (await onSimpan({ kode, label, aktif: true, punya_kuota: panel.berkuota, kuota_per_hewan, berlaku_untuk: berlaku })) tutup()
  }

  if (!buka) return katalog.length < MAKS_ITEM && (
    <button type="button" onClick={() => setBuka(true)} className={`${TOMBOL.sekunder} w-full border-dashed sm:w-auto`}><Plus size={16} aria-hidden /> {panel.tambah}</button>
  )
  return (
    <form onSubmit={tambah} aria-label={panel.tambah} className="space-y-3 rounded-xl border border-primary-line p-3">
      <Isian label="Nama Pilihan" maxLength={100} placeholder={panel.contoh} autoFocus value={nama} onChange={(e) => setNama(e.target.value)} />
      <div className="grid grid-cols-2 gap-3">
        {panel.berkuota && <Isian label="Kuota / hewan" type="number" inputMode="numeric" min={1} max={20} value={kuota} onChange={(e) => setKuota(e.target.value)} />}
        <div>
          <p className={LABEL}>Berlaku untuk</p>
          <CustomSelect label="Berlaku untuk" value={berlaku} options={BERLAKU} onChange={(v) => setBerlaku(v as ItemPermintaan['berlaku_untuk'])} />
        </div>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={tutup} className={TOMBOL.sekunder}>Batal</button>
        <button type="submit" disabled={terkunci} className={`${TOMBOL.utama} flex-1 text-white! sm:flex-none`}>{proses ? 'Menyimpan...' : 'Simpan Pilihan'}</button>
      </div>
    </form>
  )
}

/** Aturan dan daftar chip permintaan di formulir publik. Setiap perubahan langsung tersimpan.
 *  `terpakai`: kode yang masih diminta dan jenis hewan pemintanya. Jenisnya terkunci, tidak bisa dihapus, dan harus tetap berlaku untuk hewan itu, sama seperti aturan di server. */
export default function KatalogPermintaan({ awal, terpakai, onKotor }: { awal: AturanPermintaan; terpakai: Map<string, Set<JenisHewan>>; onKotor: (kotor: boolean) => void }) {
  const router = useRouter()
  const [aturan, setAturan] = useState<AturanPermintaan>({
    permintaan_aktif: awal.permintaan_aktif, maks_permintaan_sapi: awal.maks_permintaan_sapi,
    maks_permintaan_kambing: awal.maks_permintaan_kambing, katalog_permintaan: awal.katalog_permintaan,
  })
  const [proses, setProses] = useState<string | null>(null) // kunci kontrol yang sedang disimpan
  const [turun, setTurun] = useState<{ label: string; kuota: number; hewan: number; lanjut: () => void } | null>(null) // menunggu persetujuan kuota turun
  const ketikan = useRef<Record<string, boolean>>({}) // form tambah mana yang sedang diisi
  const { permintaan_aktif: aktif, katalog_permintaan: katalog } = aturan
  const catatKetikan = useCallback((judul: string, kotor: boolean) => {
    ketikan.current[judul] = kotor
    onKotor(Object.values(ketikan.current).some(Boolean))
  }, [onKotor])

  // Tampil lebih dulu, dikembalikan bila server menolak. Semua kontrol terkunci selama proses supaya katalog tidak saling menimpa.
  async function simpan(kunci: string, isi: Partial<AturanPermintaan> & { setuju_kuota_turun?: true }, pesan: string, tombol?: HTMLElement): Promise<boolean> {
    if (proses) return false
    const sebelum = aturan
    const tampil = { ...isi }
    delete tampil.setuju_kuota_turun
    setAturan((p) => ({ ...p, ...tampil }))
    setProses(kunci)
    try {
      const res = await fetch('/api/workspace', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(isi) })
      const data = await res.json()
      if (data.kuota_turun) {
        setAturan(sebelum)
        setTurun({ ...data.kuota_turun, lanjut: () => { setTurun(null); void simpan(kunci, { ...isi, setuju_kuota_turun: true }, pesan) } })
        return false
      }
      if (!res.ok) throw new Error(data.error)
      toast.success(pesan, { description: data.cadangan_naik > 0 ? `${data.cadangan_naik} antrean cadangan otomatis naik menjadi Terkonfirmasi.` : undefined })
      if (data.cadangan_naik === null) toast.warning('Kuota tersimpan, tetapi antrean cadangan belum dinaikkan. Simpan ulang kuotanya beberapa saat lagi.')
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

  async function pindahJenis(item: ItemPermintaan, tujuan: Panel) {
    const sukses = await ubahItem(item, { punya_kuota: tujuan.berkuota, kuota_per_hewan: tujuan.berkuota ? 1 : null },
      `${item.label} dipindah ke ${tujuan.judul}${tujuan.berkuota ? ', kuota 1 per hewan' : ''}`)
    // Kartunya berpindah panel: fokus ikut, supaya panitia melihat tempat barunya
    if (sukses) document.getElementById(`jenis-${item.kode}`)?.focus()
  }

  return (
    <section aria-labelledby="judul-permintaan" className={`${KARTU} p-3 sm:p-4`}>
      <h2 id="judul-permintaan" className="text-sm font-semibold text-body">Aturan &amp; Katalog Permintaan Khusus</h2>
      <p className="mb-3 mt-0.5 text-sm text-muted">Pilihan yang bisa diminta pendaftar untuk tiap nama. Setiap perubahan langsung tersimpan.</p>
      <Saklar utama label="Izinkan Permintaan Khusus" aktif={aktif} teks={['Diizinkan', 'Dimatikan']} terkunci={proses !== null} proses={proses === 'utama'}
        onUbah={(b) => simpan('utama', { permintaan_aktif: !aktif }, aktif ? 'Permintaan khusus dimatikan' : 'Permintaan khusus diizinkan', b)} />

      {/* Saat redup semua teks memakai warna paling tegas, supaya tetap di atas 4,5:1 */}
      <div className={`mt-4 space-y-4 transition-opacity duration-150 motion-reduce:transition-none ${aktif ? '' : 'opacity-65 [&_*]:text-heading!'}`}>
        {PANEL.map((panel, n) => (
          <section key={panel.judul} aria-labelledby={`panel-item-${n}`} className="space-y-3 rounded-2xl border border-line-strong p-2.5 sm:p-4">
            <div>
              <h3 id={`panel-item-${n}`} className="text-base font-bold text-heading">{panel.judul}</h3>
              <p className="text-xs text-muted">{panel.keterangan}</p>
            </div>
            {panel.berkuota && (
              <div className="space-y-3 sm:rounded-xl sm:bg-surface-2 sm:p-3">
                <div className="grid gap-3 lg:grid-cols-2">
                  <PilihSatu turunBaris label="Batas per orang, Sapi" nilai={kunciBatas(aturan.maks_permintaan_sapi)} pilihan={BATAS}
                    onPilih={(v) => simpan('sapi', { maks_permintaan_sapi: v === 'bebas' ? null : Number(v) }, 'Batas bagian hewan sapi disimpan')} />
                  <PilihSatu turunBaris label="Batas per orang, Kambing" nilai={kunciBatas(aturan.maks_permintaan_kambing)} pilihan={BATAS.filter((b) => b.key !== '3')}
                    onPilih={(v) => simpan('kambing', { maks_permintaan_kambing: v === 'bebas' ? null : Number(v) }, 'Batas bagian hewan kambing disimpan')} />
                </div>
                <p className="text-xs text-muted">Hanya membatasi pilihan Bagian Hewan di bawah. Aktivitas &amp; Pengolahan tetap bisa dipilih selama aktif.</p>
              </div>
            )}
            <ul aria-label={panel.judul} className="grid gap-2 lg:grid-cols-2">
              {katalog.filter((i) => i.punya_kuota === panel.berkuota).map((i) => {
                const peminta = terpakai.get(i.kode)
                const dipakai = !!peminta
                const cocok = BERLAKU.filter((b) => b.value === i.berlaku_untuk || b.value === 'SEMUA' || !peminta || [...peminta].every((j) => j === b.value))
                return (
                  <li key={i.kode} className="min-w-0 rounded-xl border border-line p-2">
                    <Saklar label={i.label} aktif={i.aktif} teks={['Aktif', 'Mati']} netral={!aktif} terkunci={proses !== null} proses={proses === i.kode}
                      onUbah={(b) => ubahItem(i, { aktif: !i.aktif }, `${i.label} ${i.aktif ? 'dimatikan' : 'diaktifkan'}`, b)} />
                    <div className="mt-2 flex items-center gap-2">
                      {i.punya_kuota && (
                        <label className="flex flex-shrink-0 items-center gap-2 text-xs font-semibold text-body">Kuota / hewan
                          <input key={i.kuota_per_hewan} type="number" inputMode="numeric" min={1} max={20} defaultValue={i.kuota_per_hewan ?? 1} aria-label={`Kuota ${i.label} per hewan`}
                            onBlur={(e) => simpanKuota(i, e.currentTarget)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} className={`${INPUT} min-h-11 w-14! px-2 text-center`} />
                        </label>
                      )}
                      <div className="ml-auto min-w-0 max-w-36 flex-1">
                        <CustomSelect label={`${i.label} berlaku untuk`} value={i.berlaku_untuk} options={cocok}
                          onChange={(v) => { if (v !== i.berlaku_untuk) void ubahItem(i, { berlaku_untuk: v as ItemPermintaan['berlaku_untuk'] }, `${i.label}: ${BERLAKU.find((b) => b.value === v)!.label}`) }} />
                      </div>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <button id={`jenis-${i.kode}`} type="button" aria-label={`${panel.pindah}: ${i.label}`} aria-describedby={dipakai ? `dipakai-${i.kode}` : undefined} disabled={dipakai || proses !== null}
                        onClick={() => pindahJenis(i, PANEL[1 - n])} className={`${TOMBOL.sekunder} min-w-0 flex-1 px-3`}><ArrowDownUp size={16} aria-hidden className="flex-shrink-0" /> {panel.pindah}</button>
                      {!KODE_BAWAAN.includes(i.kode) && (
                        <button type="button" aria-label={`Hapus pilihan ${i.label}`} aria-describedby={dipakai ? `dipakai-${i.kode}` : undefined} disabled={dipakai || proses !== null} className={`${TOMBOL_IKON} text-gagal`}
                          onClick={() => simpan(i.kode, { katalog_permintaan: katalog.filter((x) => x.kode !== i.kode) }, `Pilihan ${i.label} dihapus`)}><Trash2 size={16} aria-hidden /></button>
                      )}
                    </div>
                    {dipakai && <p id={`dipakai-${i.kode}`} className="mt-1 px-1 text-xs text-muted">Sudah dipakai di pengajuan aktif</p>}
                  </li>
                )
              })}
            </ul>
            <TambahItem panel={panel} katalog={katalog} terkunci={proses !== null} proses={proses === `tambah-${n}`} onKotor={catatKetikan}
              onSimpan={(item) => simpan(`tambah-${n}`, { katalog_permintaan: [...katalog, item] }, `${item.label} ditambahkan ke ${panel.judul}`)} />
          </section>
        ))}
      </div>
      {turun && (
        <Modal judul="Turunkan Kuota?" onClose={() => setTurun(null)}
          kaki={<>
            <button type="button" onClick={() => setTurun(null)} className={TOMBOL.sekunder}>Batal</button>
            <button type="button" onClick={turun.lanjut} className={TOMBOL.bahaya}>Ya, Turunkan</button>
          </>}>
          <p className="text-sm"><strong className="text-heading">{turun.hewan} hewan</strong> sudah punya {turun.label} terkonfirmasi lebih dari {turun.kuota}. Konfirmasi itu tetap berlaku dan tidak dihapus; kuota baru hanya membatasi permintaan berikutnya.</p>
        </Modal>
      )}
      {!aktif && <p className="mt-3 text-xs text-muted">Pengaturan tersimpan, tetapi pilihan permintaan tidak tampil ke pendaftar. Permintaan yang sudah tercatat tetap berlaku.</p>}
    </section>
  )
}
