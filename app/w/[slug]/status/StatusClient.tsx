'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ArrowRight, ClipboardCheck, ListChecks, Megaphone, Pencil, ScrollText, Video } from 'lucide-react'
import { STATUS_ORDER } from '@/types'
import { STATUS_CONFIG } from '@/lib/statusLabels'
import type { BagianHewan, HasilWa, HewanStation, StatusHewan, JenisHewan, Paket, Penerimaan } from '@/types'
import { isValidGDriveUrl, convertGDriveToPreview } from '@/lib/utils'
import { cocokPaket, cocokPenerimaan, FASE_SEMBELIH, statusBerikutnya, statusMundur, type FilterPenerimaan } from '@/lib/lapangan'
import { labelPaket, paketTampil } from '@/lib/paket'
import { cariQr } from '@/lib/cariQr'
import { pesanError } from '@/lib/errors'
import { useWorkspace } from '@/context/WorkspaceContext'
import MemuatModal from '@/components/ui/MemuatModal'
import Modal from '@/components/ui/Modal'
import Strip from '@/components/ui/Strip'
import { BarisChip, BilahMassal, Centang, Isian, KotakCari, Paginasi, PilihPaket, TombolScan } from '@/components/ui/kontrol'
import { JUDUL, KARTU, LENCANA, TOMBOL } from '@/components/ui/gaya'
import { useKabarWa, type Kabar } from '@/components/dashboard/KabarWa'
import { bolehCheckIn, CheckInModal, LencanaPenerimaan, PilihPenerimaan } from '@/components/dashboard/CheckIn'

// Diunduh saat dibuka: kamera, pembaca QR, dan layar station tidak menambah JS awal halaman
const StationModal = dynamic(() => import('@/components/station/StationModal'), { ssr: false, loading: MemuatModal })
const ScanProgres = dynamic(() => import('@/components/scan/ScanProgres'), { ssr: false, loading: MemuatModal })

interface HewanItem extends Penerimaan {
  id: string
  kode_resi: string
  jenis_hewan: JenisHewan
  id_paket: string
  status: StatusHewan
  url_dokumentasi: string | null
  bagian_terverifikasi: Record<BagianHewan, boolean>
  dipanggil_pada: string | null
}

const STATION: StatusHewan[] = ['DIPANGGIL', 'PENGULITAN', 'PENCACAHAN', 'PACKING']
const JEDA_SENTUH_GANDA = 700

function PilihTahap({ nilai, sekarang, onPilih }: { nilai: StatusHewan; sekarang?: StatusHewan; onPilih: (s: StatusHewan) => void }) {
  return (
    <>
      <div className="space-y-3">
        {FASE_SEMBELIH.map(({ nama, status }) => (
          <div key={nama} role="group" aria-label={nama}>
            <p aria-hidden className="mb-1.5 text-xs font-bold text-muted">{nama}</p>
            <div className="grid grid-cols-2 gap-2">
              {status.map((s) => {
                const { labelShort, color, bg, border } = STATUS_CONFIG[s]
                const aktif = nilai === s
                return (
                  <button key={s} type="button" aria-pressed={aktif} onClick={() => onPilih(s)}
                    style={aktif ? { background: bg, borderColor: border, color } : undefined}
                    className={`min-h-11 cursor-pointer rounded-xl border px-3 py-2 text-left text-sm font-semibold ${aktif ? '' : 'border-line-strong bg-surface text-body hover:bg-surface-2'}`}>
                    {labelShort}
                    {sekarang === s && <span className="block text-xs font-normal">Status saat ini</span>}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      {nilai !== sekarang && (nilai === 'SEDANG_DISEMBELIH' || nilai === 'SELESAI') && (
        <p className="mt-3 text-xs text-muted">Bila statusnya berubah, jamaah yang punya nomor HP dikirimi pesan WhatsApp.</p>
      )}
    </>
  )
}

function PeringatanMundur({ sekarang, baru }: { sekarang: StatusHewan[]; baru: StatusHewan }) {
  const mundur = sekarang.filter((s) => statusMundur(s, baru))
  if (!mundur.length) return null
  return (
    <p role="alert" className="mt-3 rounded-xl border border-(--gagal-line) bg-gagal-soft px-3.5 py-2.5 text-sm text-gagal">
      {sekarang.length > 1 ? `Status ${mundur.length} dari ${sekarang.length} hewan akan dimundurkan.` : 'Status hewan akan dimundurkan.'}
      {mundur.includes('SELESAI') && ' Hewan yang dagingnya sudah diterima atau sedang diantar akan ditolak. Selain itu, catatan gagal antarnya dikosongkan.'}
    </p>
  )
}

export default function StatusClient({ paket, hewanList, kantong }: { paket: Paket[]; hewanList: HewanItem[]; kantong: Record<string, { terlabel: number; total: number }> }) {
  const router = useRouter()
  const { permissions } = useWorkspace()
  const bisaUbah = permissions.status === 'full'
  const { catat, panel: panelWa } = useKabarWa()
  const [list, setList] = useState<HewanItem[]>(hewanList)
  const [modal, setModal] = useState<{ hewan: HewanItem; statusBaru: StatusHewan; urlDok: string } | null>(null)
  const [loading, setLoading] = useState(false)
  const [idPaket, setIdPaket] = useState('SEMUA')
  const [tahap, setTahap] = useState<'SEMUA' | StatusHewan>('SEMUA')
  const [tiba, setTiba] = useState<FilterPenerimaan>('SEMUA')
  const [checkIn, setCheckIn] = useState<HewanItem | null>(null)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(20)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkModal, setBulkModal] = useState<{ pilihan: HewanItem[]; statusBaru: StatusHewan } | null>(null)
  const [bulkLoading, setBulkLoading] = useState(false)
  // Hewan yang sedang dimajukan. Selama terisi semua tombol Lanjut terkunci: setelah satu kartu
  // berpindah tahap, kartu lain bisa bergeser ke bawah jari dan ikut tersentuh.
  const [maju, setMaju] = useState<string | null>(null)
  const [station, setStation] = useState<HewanStation | null>(null)
  const [membuka, setMembuka] = useState<string | null>(null)
  const [scan, setScan] = useState(false)

  // Sync state dengan props baru setelah router.refresh()
  const [propsLama, setPropsLama] = useState(hewanList)
  if (propsLama !== hewanList) {
    setPropsLama(hewanList)
    setList(hewanList)
  }

  const cari = search.toLowerCase().trim()
  const paketTersedia = paketTampil(paket, list) // dari semua hewan, supaya chip tidak hilang saat tahap diganti
  // Angka di tiap baris filter mengikuti baris lainnya, jadi sama dengan jumlah kartu yang akan muncul
  const cocokKode = list.filter((h) => h.kode_resi.toLowerCase().includes(cari))
  const cocokCari = cocokKode.filter((h) => cocokPenerimaan(h, tiba))
  const sejenis = cocokCari.filter((h) => cocokPaket(h, idPaket))
  const setahap = cocokCari.filter((h) => tahap === 'SEMUA' || h.status === tahap)
  const cocokSemua = sejenis.filter((h) => tahap === 'SEMUA' || h.status === tahap)
  // Yang dipanggil ke depan selalu paling atas, dari yang paling lama menunggu
  const filtered = [
    ...cocokSemua.filter((h) => h.status === 'DIPANGGIL').sort((a, b) => (a.dipanggil_pada ?? '').localeCompare(b.dipanggil_pada ?? '')),
    ...cocokSemua.filter((h) => h.status !== 'DIPANGGIL'),
  ]

  // Reset ke halaman 1 saat search / filter berubah
  const kunciFilter = `${idPaket}|${tahap}|${tiba}|${search}`
  const [kunciLama, setKunciLama] = useState(kunciFilter)
  if (kunciLama !== kunciFilter) {
    setKunciLama(kunciFilter)
    setPage(1)
  }
  // Daftar bisa menyusut setelah hewan pindah tahap
  const halaman = perPage === 0 ? 1 : Math.min(page, Math.max(1, Math.ceil(filtered.length / perPage)))
  const paginated = perPage === 0 ? filtered : filtered.slice((halaman - 1) * perPage, halaman * perPage)

  function toggleSelect(id: string) {
    setSelected((p) => {
      const n = new Set(p)
      if (!n.delete(id)) n.add(id)
      return n
    })
  }

  const allFilteredSelected = filtered.length > 0 && filtered.every((h) => selected.has(h.id))

  function toggleSelectAllFiltered() {
    setSelected((p) => {
      const n = new Set(p)
      filtered.forEach((h) => { if (allFilteredSelected) n.delete(h.id); else n.add(h.id) })
      return n
    })
  }

  function openBulkModal() {
    const pilihan = list.filter((h) => selected.has(h.id))
    setBulkModal({ pilihan, statusBaru: pilihan[0]?.status ?? 'TERDAFTAR' })
  }

  async function ubahStatus(body: { id_hewan: string; status_baru: StatusHewan; status_sebelum: StatusHewan; url_dokumentasi?: string | null }) {
    const res = await fetch('/api/hewan', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error)
    return data.wa as HasilWa | undefined
  }
  const kabar = (h: { id: string; kode_resi: string }, status: StatusHewan, wa?: HasilWa): Kabar[] =>
    wa && (status === 'SEDANG_DISEMBELIH' || status === 'SELESAI') ? [{ label: h.kode_resi, wa, ulang: { jenis: 'STATUS', id: h.id, status } }] : []

  async function handleLanjut(h: Pick<HewanItem, 'id' | 'kode_resi' | 'status'>, status_baru: StatusHewan) {
    setMaju(h.id)
    try {
      const wa = await ubahStatus({ id_hewan: h.id, status_baru, status_sebelum: h.status })
      setList((prev) => prev.map((x) => x.id === h.id
        ? { ...x, status: status_baru, dipanggil_pada: status_baru === 'DIPANGGIL' ? new Date().toISOString() : x.dipanggil_pada } : x))
      setStation(null)
      toast.success(`${h.kode_resi}: ${STATUS_CONFIG[status_baru].label}`)
      catat(kabar(h, status_baru, wa))
    } catch (e) {
      toast.error(pesanError(e, 'Gagal memperbarui status'))
    } finally {
      router.refresh()
      setTimeout(() => setMaju(null), JEDA_SENTUH_GANDA)
    }
  }

  // Selalu mengambil data terbaru: petugas lain bisa sudah mencentang dari HP-nya
  async function bukaStation(h: HewanItem) {
    setMembuka(h.id)
    try {
      const hasil = await cariQr(h.kode_resi)
      if (hasil.tipe === 'hewan') setStation(hasil.data)
    } catch (e) {
      toast.error(pesanError(e, 'Gagal membuka data hewan'))
    } finally {
      setMembuka(null)
    }
  }

  function hasilScan(hewan: HewanStation) {
    setScan(false)
    const item = list.find((h) => h.id === hewan.id)
    if (hewan.status === 'TERDAFTAR' && item && bolehCheckIn(permissions, hewan.status)) setCheckIn(item)
    else setStation(hewan)
  }

  async function handleBulkSimpan() {
    if (!bulkModal) return
    const { pilihan, statusBaru } = bulkModal
    setBulkLoading(true)
    const results = await Promise.allSettled(pilihan.map((h) =>
      ubahStatus({ id_hewan: h.id, status_baru: statusBaru, status_sebelum: h.status })))
    const berhasil = pilihan.filter((_, i) => results[i].status === 'fulfilled').map((h) => h.id)
    const alasan = results.flatMap((r) => r.status === 'rejected' ? [pesanError(r.reason, 'Gagal memperbarui status')] : [])

    setList((prev) => prev.map((h) => berhasil.includes(h.id) ? { ...h, status: statusBaru } : h))
    if (alasan.length === 0) toast.success(`${berhasil.length} hewan: ${STATUS_CONFIG[statusBaru].label}`)
    else toast.error(`${berhasil.length} berhasil, ${alasan.length} tidak diubah`, {
      duration: 10_000,
      description: <ul className="list-disc pl-4">
        {alasan.slice(0, 5).map((a, i) => <li key={i}>{a}</li>)}
        {alasan.length > 5 && <li>dan {alasan.length - 5} hewan lain, tetap tercentang di daftar</li>}
      </ul>,
    })

    catat(pilihan.flatMap((h, i) => { const r = results[i]; return r.status === 'fulfilled' ? kabar(h, statusBaru, r.value) : [] }))
    // Yang gagal tetap tercentang supaya bisa dicoba lagi
    setSelected(new Set(pilihan.map((h) => h.id).filter((id) => !berhasil.includes(id))))
    setBulkModal(null)
    setBulkLoading(false)
    router.refresh()
  }

  async function handleSimpan() {
    if (!modal) return
    if (modal.urlDok && !isValidGDriveUrl(modal.urlDok)) {
      toast.error('Link Google Drive tidak valid'); return
    }

    // URL baru: kirim link preview. Dikosongkan: null (hapus). Tidak berubah: undefined (tidak dikirim).
    const url_dokumentasi = modal.urlDok
      ? convertGDriveToPreview(modal.urlDok)
      : modal.hewan.url_dokumentasi ? null : undefined

    setLoading(true)
    try {
      const wa = await ubahStatus({ id_hewan: modal.hewan.id, status_baru: modal.statusBaru, status_sebelum: modal.hewan.status, url_dokumentasi })
      setList((prev) => prev.map((h) => h.id === modal.hewan.id
        ? { ...h, status: modal.statusBaru, url_dokumentasi: url_dokumentasi === undefined ? h.url_dokumentasi : url_dokumentasi }
        : h))
      toast.success(`${modal.hewan.kode_resi}: ${STATUS_CONFIG[modal.statusBaru].label}`)
      catat(kabar(modal.hewan, modal.statusBaru, wa))
      setModal(null)
    } catch (e) {
      toast.error(pesanError(e, 'Gagal memperbarui status'))
    } finally {
      router.refresh()
      setLoading(false)
    }
  }

  const jumlah = (s: StatusHewan) => list.filter((h) => h.status === s).length

  /** Tahap yang punya layar kerja sendiri; tombol lanjutnya ada di dalam layar itu. */
  function isiStation(h: HewanItem): { ikon: React.ReactNode; label: string } | null {
    if (h.status === 'DIPANGGIL') return { ikon: <ScrollText size={16} aria-hidden />, label: 'Layar Marbot' }
    if (h.status === 'PENGULITAN') return { ikon: <ListChecks size={16} aria-hidden />, label: `Bagian ${Object.values(h.bagian_terverifikasi).filter(Boolean).length} / 5` }
    const k = kantong[h.id]
    if (h.status === 'PACKING') return { ikon: <ListChecks size={16} aria-hidden />, label: k ? `${k.terlabel} / ${k.total} Terlabel` : 'Cek Kantong' }
    return null
  }

  return (
    <div className={`animate-slide-up space-y-3 ${bisaUbah ? 'pb-20' : ''}`}>
      <div>
        <h1 className={JUDUL}>Progres Sembelih</h1>
        {!bisaUbah && <p className="mt-0.5 text-sm text-muted">Mode lihat saja</p>}
      </div>

      {panelWa}

      <Strip data={[
        { label: 'Total', nilai: list.length },
        { label: 'Proses', nilai: list.length - jumlah('TERDAFTAR') - jumlah('SELESAI'), warna: 'var(--proses)' },
        { label: 'Siap Distribusi', nilai: jumlah('SELESAI'), warna: 'var(--selesai)' },
        { label: 'Dokumentasi', nilai: list.filter((h) => h.url_dokumentasi).length },
      ]} />

      <section aria-label="Antrean per Station" className="grid grid-cols-4 gap-1.5 sm:gap-2">
        {STATION.map((s) => {
          const { labelShort, color, bg, border } = STATUS_CONFIG[s]
          const aktif = tahap === s
          return (
            <button key={s} type="button" aria-pressed={aktif} onClick={() => setTahap(aktif ? 'SEMUA' : s)}
              style={aktif ? { background: bg, borderColor: border, color } : undefined}
              className={`flex min-h-14 min-w-0 cursor-pointer flex-col items-center justify-center rounded-xl border px-1 ${aktif ? '' : 'border-line-strong bg-surface text-body hover:bg-surface-2'}`}>
              <span className={`text-xl font-extrabold leading-tight ${aktif ? '' : 'text-heading'}`}>{jumlah(s)}</span>
              <span className="text-[11px] font-semibold sm:text-xs">{labelShort}</span>
            </button>
          )
        })}
      </section>

      <div className="flex">
        <KotakCari label="Cari kode resi" nilai={search} onUbah={setSearch} />
      </div>
      <PilihPaket paket={paketTersedia} hewan={setahap} nilai={idPaket} onPilih={setIdPaket} />
      <BarisChip label="Tahap" nilai={tahap} onPilih={setTahap} pilihan={[
        { key: 'SEMUA', label: 'Semua Tahap', jumlah: sejenis.length },
        ...STATUS_ORDER.map((s) => ({
          key: s, label: STATUS_CONFIG[s].labelShort, jumlah: sejenis.filter((h) => h.status === s).length, nada: STATUS_CONFIG[s],
        })),
      ]} />

      <PilihPenerimaan daftar={cocokKode} nilai={tiba} onPilih={setTiba} />

      {bisaUbah && filtered.length > 0 && (
        <div className="-my-1 flex items-center pl-1 text-sm font-medium text-body">
          <Centang label="Pilih semua hasil filter" checked={allFilteredSelected} sebagian={filtered.some((h) => selected.has(h.id))} onChange={toggleSelectAllFiltered} />
          <span aria-hidden>Pilih semua ({filtered.length})</span>
        </div>
      )}

      {filtered.length === 0 && (
        <p className={`${KARTU} px-4 py-10 text-center text-sm text-muted`}>
          {list.length === 0 ? 'Belum ada hewan pada periode ini.' : 'Tidak ada hewan dengan filter ini.'}
        </p>
      )}

      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {paginated.map((h) => {
          const sg = STATUS_CONFIG[h.status]
          const berikut = statusBerikutnya(h.status)
          const dipilih = selected.has(h.id)
          const isi = isiStation(h)
          return (
            <li key={h.id} className={`flex flex-col rounded-2xl border p-2 ${dipilih ? 'border-primary-line bg-primary-soft' : h.status === 'DIPANGGIL' ? 'border-(--proses-line) bg-(--proses-soft) ring-2 ring-(--proses-line)' : 'border-line bg-surface'}`}>
              <div className={`flex min-h-11 items-center ${bisaUbah ? '' : 'pl-2'}`}>
                {bisaUbah && <Centang label={`Pilih ${h.kode_resi}`} checked={dipilih} onChange={() => toggleSelect(h.id)} />}
                <p className="min-w-0 flex-1 whitespace-nowrap">
                  <span className="font-mono text-[15px] font-extrabold text-heading">{h.kode_resi}</span>
                  <span className="ml-1.5 text-xs text-muted">{labelPaket(paket.find((p) => p.id === h.id_paket) ?? { jenis_hewan: h.jenis_hewan, kode_huruf: '' })}</span>
                </p>
                {h.url_dokumentasi && <Video size={16} role="img" aria-label="Ada dokumentasi" className="mx-2 flex-shrink-0 text-primary-text" />}
                <span className={`${LENCANA} mr-1`} style={{ background: sg.bg, color: sg.color, borderColor: sg.border }}>{sg.labelShort}</span>
              </div>
              <div className="px-2 pt-0.5 empty:hidden"><LencanaPenerimaan hewan={h} /></div>
              {bisaUbah && (
                <div className="mt-1.5 flex gap-2">
                  {/* Hewan yang baru datang diperiksa dulu; menaikkan tanpa check-in tetap bisa lewat tombol pensil */}
                  {bolehCheckIn(permissions, h.status) && (
                    <button type="button" onClick={() => setCheckIn(h)} aria-label={`Check-in tiba ${h.kode_resi}`}
                      className={h.status === 'TERDAFTAR' ? `${TOMBOL.utama} flex-1 whitespace-nowrap px-1` : `${TOMBOL.sekunder} order-1 px-3`}>
                      <ClipboardCheck size={16} aria-hidden />{h.status === 'TERDAFTAR' && 'Check-In Tiba'}
                    </button>
                  )}
                  {isi && (
                    <button type="button" disabled={membuka !== null || maju !== null} onClick={() => bukaStation(h)} className={`${TOMBOL.utama} flex-1 whitespace-nowrap px-1`}>
                      {isi.ikon}{membuka === h.id ? 'Membuka...' : isi.label}<span className="sr-only"> {h.kode_resi}</span>
                    </button>
                  )}
                  {berikut && !isi && h.status !== 'TERDAFTAR' && (
                    <button type="button" disabled={maju !== null} onClick={() => handleLanjut(h, berikut)} className={`${TOMBOL.utama} flex-1 gap-1 whitespace-nowrap px-1`}>
                      {maju === h.id ? 'Menyimpan...' : berikut === 'DIPANGGIL' ? <><Megaphone size={16} aria-hidden /> Panggil<span className="sr-only"> {h.kode_resi}</span></> : <>Lanjut ke {STATUS_CONFIG[berikut].labelShort} <ArrowRight size={16} aria-hidden /></>}
                    </button>
                  )}
                  <button type="button" className={`${TOMBOL.sekunder} order-2 px-3 ${berikut ? '' : 'flex-1'}`}
                    aria-label={`Ubah status atau dokumentasi ${h.kode_resi}`}
                    onClick={() => setModal({ hewan: h, statusBaru: h.status, urlDok: h.url_dokumentasi ?? '' })}>
                    <Pencil size={16} aria-hidden />{!berikut && 'Ubah / Dokumentasi'}
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>

      <Paginasi total={filtered.length} halaman={halaman} perHalaman={perPage} pilihan={[10, 20, 50, 0]} satuan="hewan"
        onHalaman={setPage} onPerHalaman={(n) => { setPerPage(n); setPage(1) }} />

      <BilahMassal jumlah={selected.size} satuan="hewan" onBatal={() => setSelected(new Set())} onUbah={openBulkModal} />

      {bisaUbah && selected.size === 0 && <TombolScan onClick={() => setScan(true)} />}
      {scan && <ScanProgres onHewan={hasilScan} onBerubah={() => router.refresh()} onClose={() => setScan(false)} />}
      {station && (
        <StationModal awal={station} menyimpan={maju !== null} onLanjut={handleLanjut} onClose={() => { setStation(null); router.refresh() }} />
      )}

      {checkIn && (
        <CheckInModal hewan={checkIn} onClose={() => setCheckIn(null)} onSimpan={(baru) => setList((p) => p.map((h) => h.id === baru.id ? baru : h))} />
      )}

      {modal && (
        <Modal judul={modal.hewan.kode_resi} keterangan="Ubah status dan dokumentasi" onClose={() => setModal(null)}
          kaki={<>
            <button type="button" onClick={() => setModal(null)} className={TOMBOL.sekunder}>Batal</button>
            <button type="button" onClick={handleSimpan} disabled={loading} className={TOMBOL.utama}>{loading ? 'Menyimpan...' : 'Simpan Status'}</button>
          </>}>
          <PilihTahap nilai={modal.statusBaru} sekarang={modal.hewan.status} onPilih={(statusBaru) => setModal({ ...modal, statusBaru })} />
          <PeringatanMundur sekarang={[modal.hewan.status]} baru={modal.statusBaru} />
          <div className="mt-4">
            <Isian label="Link Dokumentasi Google Drive (opsional)" type="url" value={modal.urlDok} placeholder="https://drive.google.com/file/d/..."
              onChange={(e) => setModal({ ...modal, urlDok: e.target.value })} />
            {modal.urlDok && !isValidGDriveUrl(modal.urlDok) && <p role="alert" className="mt-1.5 text-sm text-gagal">Format link tidak valid</p>}
            {modal.hewan.url_dokumentasi && (modal.urlDok ? (
              <button type="button" onClick={() => setModal({ ...modal, urlDok: '' })} className={`${TOMBOL.bahayaLembut} mt-2 w-full`}>Hapus Dokumentasi</button>
            ) : (
              <p className="mt-1.5 text-sm text-gagal">Dokumentasi akan dihapus saat disimpan</p>
            ))}
          </div>
        </Modal>
      )}

      {bulkModal && (
        <Modal judul="Ubah Status Massal" keterangan={`${bulkModal.pilihan.length} hewan akan diubah. Dokumentasi tidak berubah.`} onClose={() => setBulkModal(null)}
          kaki={<>
            <button type="button" onClick={() => setBulkModal(null)} className={TOMBOL.sekunder}>Batal</button>
            <button type="button" onClick={handleBulkSimpan} disabled={bulkLoading} className={TOMBOL.utama}>{bulkLoading ? 'Menyimpan...' : `Simpan ${bulkModal.pilihan.length} Hewan`}</button>
          </>}>
          <PilihTahap nilai={bulkModal.statusBaru} onPilih={(statusBaru) => setBulkModal({ ...bulkModal, statusBaru })} />
          <PeringatanMundur sekarang={bulkModal.pilihan.map((h) => h.status)} baru={bulkModal.statusBaru} />
        </Modal>
      )}
    </div>
  )
}
