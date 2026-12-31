'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  ArrowRightLeft, ChevronDown, ClipboardCheck, ListOrdered, Copy, FileSpreadsheet, MapPin, MoreHorizontal, Pencil, Phone, Plus, Printer, Trash2, Upload,
} from 'lucide-react'
import { STATUS_ORDER } from '@/types'
import { METODE_AMBIL, STATUS_CONFIG } from '@/lib/statusLabels'
import type { AturanPermintaan, Bayar, ItemPermintaan, PermintaanTampil, StatusHewan, JenisHewan, Hewan as HewanDasar, Jamaah as JamaahDasar, JamaahFormData, MetodeAmbil, Penerimaan, Role } from '@/types'
import { generateKodeResi, getMaxJamaah } from '@/lib/utils'
import { bisaTerimaJamaah, cocokJenis, cocokPenerimaan, kelompokHewan, nomorJamaah, type FilterJenis, type FilterPenerimaan } from '@/lib/lapangan'
import { MAX_RUPIAH, rupiah } from '@/lib/pendaftaran'
import { hitungBayar } from '@/lib/rekap'
import { chipPanitia } from '@/lib/permintaan'
import { pesanError } from '@/lib/errors'
import { useWorkspace } from '@/context/WorkspaceContext'
import Modal from '@/components/ui/Modal'
import Strip from '@/components/ui/Strip'
import { CustomSelect } from '@/components/ui/CustomSelect'
import { AreaTeks, Isian, KotakCari, Paginasi, PilihJenis, salin } from '@/components/ui/kontrol'
import { JUDUL, KARTU, LABEL, LENCANA, TOMBOL, TOMBOL_IKON } from '@/components/ui/gaya'
import CetakPickerModal from '@/components/cetak/CetakPickerModal'
import LencanaPermintaan from '@/components/permintaan/LencanaPermintaan'
import PilihPermintaan from '@/components/permintaan/PilihPermintaan'
import MemuatModal from '@/components/ui/MemuatModal'
import { FormBayar, galatEditBayar, LencanaBayar, RingkasBayar } from '@/components/dashboard/Bayar'
import { bolehCheckIn, CheckInModal, LencanaPenerimaan, PilihPenerimaan } from '@/components/dashboard/CheckIn'

type Hewan = HewanDasar & Penerimaan
type Jamaah = JamaahDasar & Bayar

// Berat dan jarang dipakai (xlsx saja lebih dari 400 KB), jadi baru diunduh saat dibuka
const LabelPVCModal = dynamic(() => import('@/components/cetak/LabelPVCModal'), { ssr: false, loading: MemuatModal })
const TagHewanModal = dynamic(() => import('@/components/cetak/TagHewanModal'), { ssr: false, loading: MemuatModal })
const MarbotModal = dynamic(() => import('@/components/cetak/MarbotModal'), { ssr: false, loading: MemuatModal })
const PenyembelihanModal = dynamic(() => import('@/components/cetak/PenyembelihanModal'), { ssr: false, loading: MemuatModal })
const PanelKuota = dynamic(() => import('@/components/permintaan/PanelKuota'), { ssr: false, loading: MemuatModal })
const ImportModal = dynamic(() => import('@/components/import/ImportModal'), { ssr: false, loading: MemuatModal })

const EMPTY_JAMAAH: JamaahFormData = { nama_lengkap: '', atas_nama: '', no_hp: '', alamat_lengkap: '', metode_ambil: 'DIANTAR', catatan_khusus: '', permintaan_kode: [] }
const PILIHAN_STATUS = [
  { value: 'SEMUA', label: 'Semua Status' },
  ...STATUS_ORDER.map((s) => ({ value: s, label: STATUS_CONFIG[s].labelShort })),
]
const PILIHAN_KELOMPOK = [
  { jenis: 'SAPI', tipe: 'A', label: 'Sapi Tipe A', sub: 'SAPI-A01, A02, ...' },
  { jenis: 'SAPI', tipe: 'B', label: 'Sapi Tipe B', sub: 'SAPI-B01, B02, ...' },
  { jenis: 'KAMBING', tipe: 'A', label: 'Kambing', sub: 'KMB-001, ...' },
] as const

type ModalType =
  | 'tambah' | 'editJamaah' | 'hapusJamaah' | 'hapusHewan' | 'pindahJamaah' | 'tambahKeHewan' | 'tukarKambing'
  | 'checkIn' | 'cetakPicker' | 'label' | 'tag' | 'marbot' | 'penyembelihan' | 'import' | 'hapusSemua' | 'kuota' | null

function FormJamaah({ nilai, chip, onUbah }: { nilai: JamaahFormData; chip: ItemPermintaan[]; onUbah: (isi: Partial<JamaahFormData>) => void }) {
  return (
    <div className="space-y-3">
      <Isian label="Nama Lengkap *" required value={nilai.nama_lengkap} onChange={(e) => onUbah({ nama_lengkap: e.target.value })} />
      <Isian label="Atas Nama / Keluarga (opsional)" value={nilai.atas_nama ?? ''} onChange={(e) => onUbah({ atas_nama: e.target.value })} />
      <Isian label="No. HP untuk WhatsApp" type="tel" value={nilai.no_hp ?? ''} onChange={(e) => onUbah({ no_hp: e.target.value })} placeholder="08xxxxxxxxxx" />
      <AreaTeks label="Alamat Lengkap" value={nilai.alamat_lengkap ?? ''} onChange={(e) => onUbah({ alamat_lengkap: e.target.value })} />
      <div role="group" aria-label="Metode ambil">
        <p className={LABEL}>Metode Ambil</p>
        <div className="flex gap-1.5">
          {(Object.keys(METODE_AMBIL) as MetodeAmbil[]).map((m) => (
            <button key={m} type="button" aria-pressed={nilai.metode_ambil === m} onClick={() => onUbah({ metode_ambil: m })}
              className={`min-h-11 flex-auto cursor-pointer rounded-xl border px-1.5 text-xs font-semibold ${nilai.metode_ambil === m
                ? 'border-primary-line bg-primary-soft text-primary-text' : 'border-line-strong bg-surface text-body hover:bg-surface-2'}`}>
              {METODE_AMBIL[m].label}
            </button>
          ))}
        </div>
      </div>
      {chip.length > 0 && (
        <div>
          <p className={LABEL}>Permintaan Khusus (opsional)</p>
          <PilihPermintaan label="Permintaan khusus" chip={chip} nilai={nilai.permintaan_kode ?? []} maks={null} onUbah={(permintaan_kode) => onUbah({ permintaan_kode })} />
        </div>
      )}
      <Isian label="Catatan Internal Panitia (opsional)" maxLength={500} placeholder="Titip lewat Pak RT" value={nilai.catatan_khusus ?? ''}
        onChange={(e) => onUbah({ catatan_khusus: e.target.value })} />
    </div>
  )
}

/** Daftar hewan tujuan untuk pindah atau tukar. */
function PilihHewan({ daftar, nilai, onPilih, info, kosong }: {
  daftar: Hewan[]; nilai: string; onPilih: (id: string) => void; info: (h: Hewan) => string; kosong: string
}) {
  if (daftar.length === 0) return <p className="py-6 text-center text-sm text-muted">{kosong}</p>
  return (
    <div className="space-y-2">
      {daftar.map((h) => (
        <button key={h.id} type="button" aria-pressed={nilai === h.id} onClick={() => onPilih(h.id)}
          className={`flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-left text-sm ${nilai === h.id
            ? 'border-primary-line bg-primary-soft text-primary-text' : 'border-line-strong bg-surface text-body hover:bg-surface-2'}`}>
          <span className="whitespace-nowrap font-mono font-bold">{h.kode_resi}</span>
          <span className="min-w-0 truncate text-xs">{info(h)}</span>
        </button>
      ))}
    </div>
  )
}

interface Props {
  hewanList: Hewan[]
  jamaahList: Jamaah[]
  permintaan: Record<string, PermintaanTampil[]>
  kodePendaftar: Record<string, string> // id jamaah ke kode di Tanda Terimanya, hanya untuk pencarian
  jumlahCadangan: number
  aturan: AturanPermintaan
  workspaceId: string
  namaWorkspace: string
  periode: { tahun: number }
  userRole: Role
}

export default function HewanClient({ hewanList, jamaahList, permintaan, kodePendaftar, jumlahCadangan, aturan, workspaceId, namaWorkspace, periode, userRole }: Props) {
  const router = useRouter()
  const { permissions } = useWorkspace()
  const bisaUbah = permissions.data_hewan === 'full'
  const [hewan, setHewan] = useState<Hewan[]>(hewanList)
  const [jamaah, setJamaah] = useState<Jamaah[]>(jamaahList)
  const [modal, setModal] = useState<ModalType>(null)
  const [search, setSearch] = useState('')
  const [filterTipe, setFilterTipe] = useState<FilterJenis>('SEMUA')
  const [filterStatus, setFilterStatus] = useState<'SEMUA' | StatusHewan>('SEMUA')
  const [filterTiba, setFilterTiba] = useState<FilterPenerimaan>('SEMUA')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(20)

  // Sync state dengan props baru setelah router.refresh()
  const [propsLama, setPropsLama] = useState({ hewanList, jamaahList })
  if (propsLama.hewanList !== hewanList || propsLama.jamaahList !== jamaahList) {
    setPropsLama({ hewanList, jamaahList })
    setHewan(hewanList)
    setJamaah(jamaahList)
  }
  // Reset ke halaman 1 saat search / filter berubah
  const kunciFilter = `${filterTipe}|${filterStatus}|${filterTiba}|${search}`
  const [kunciLama, setKunciLama] = useState(kunciFilter)
  if (kunciLama !== kunciFilter) {
    setKunciLama(kunciFilter)
    setPage(1)
  }

  // ── State form Tambah ──
  const [jenisHewan, setJenisHewan] = useState<JenisHewan>('SAPI')
  const [sapiTipe, setSapiTipe] = useState<'A' | 'B'>('A')
  const [jamaahForms, setJamaahForms] = useState<JamaahFormData[]>([{ ...EMPTY_JAMAAH }])
  const maxJamaah = getMaxJamaah(jenisHewan)

  // ── State CRUD ──
  const [selectedJamaah, setSelectedJamaah] = useState<Jamaah | null>(null)
  const [selectedHewan, setSelectedHewan] = useState<Hewan | null>(null)
  const [editForm, setEditForm] = useState<JamaahFormData>(EMPTY_JAMAAH)
  const [editBayar, setEditBayar] = useState<Pick<Bayar, 'nominal_tagihan' | 'nominal_terbayar' | 'status_bayar'>>({ nominal_tagihan: 0, nominal_terbayar: 0, status_bayar: 'BELUM_BAYAR' })
  const galatPembayaran = selectedJamaah && galatEditBayar(editBayar, selectedJamaah)
  const [pindahTargetId, setPindahTargetId] = useState<string>('')
  const [tambahKeHewanForm, setTambahKeHewanForm] = useState<JamaahFormData>(EMPTY_JAMAAH)
  const [konfirmasiHapus, setKonfirmasiHapus] = useState('')

  const jamaahPerHewan = new Map<string, Jamaah[]>()
  for (const j of jamaah) {
    if (!j.id_hewan) continue
    const isi = jamaahPerHewan.get(j.id_hewan)
    if (isi) isi.push(j)
    else jamaahPerHewan.set(j.id_hewan, [j])
  }
  const getJamaahFor = (idHewan: string) => jamaahPerHewan.get(idHewan) ?? []

  const q = search.toLowerCase().trim()
  const filtered = hewan.filter((h) =>
    cocokJenis(h, filterTipe)
    && (filterStatus === 'SEMUA' || h.status === filterStatus)
    && cocokPenerimaan(h, filterTiba)
    && (!q
      || h.kode_resi.toLowerCase().includes(q)
      || h.kode_publik.toLowerCase().includes(q)
      || getJamaahFor(h.id).some((j) => j.nama_lengkap.toLowerCase().includes(q) || j.atas_nama?.toLowerCase().includes(q) || kodePendaftar[j.id]?.toLowerCase().includes(q))))
  const cetakData = hewan.map((h) => ({ hewan: h, jamaah: getJamaahFor(h.id).map((j) => ({ ...j, permintaan: permintaan[j.id] })) }))
  const paginated = perPage === 0 ? filtered : filtered.slice((page - 1) * perPage, page * perPage)

  // ── Helpers form Tambah ──
  function updateForm(idx: number, isi: Partial<JamaahFormData>) {
    setJamaahForms((p) => p.map((j, i) => i === idx ? { ...j, ...isi } : j))
  }
  function resetTambah() {
    setJenisHewan('SAPI'); setSapiTipe('A')
    setJamaahForms([{ ...EMPTY_JAMAAH }]); setModal(null)
  }

  // ── Preview kode berikutnya: nomor aktif terkecil yang kosong, sama dengan generate_next_kode_resi() ──
  const nomorBerikut = (prefix: string) => {
    const dipakai = new Set(hewan.filter((h) => h.kode_resi.startsWith(prefix)).map((h) => parseInt(h.kode_resi.slice(prefix.length), 10)))
    let n = 1
    while (dipakai.has(n)) n++
    return n
  }
  const nextKodeSapiA   = generateKodeResi('SAPI', nomorBerikut('SAPI-A'), 'A')
  const nextKodeSapiB   = generateKodeResi('SAPI', nomorBerikut('SAPI-B'), 'B')
  const nextKodeKambing = generateKodeResi('KAMBING', nomorBerikut('KMB-'))

  // ── Hewan valid untuk pindah: tipe sama, belum masuk proses sembelih, ada slot ──
  function getPindahOptions(sumber: Hewan) {
    return hewan.filter((h) => {
      if (h.id === sumber.id) return false
      if (kelompokHewan(h) !== kelompokHewan(sumber) || !bisaTerimaJamaah(h.status)) return false
      const jumlah = getJamaahFor(h.id).length
      return jumlah < getMaxJamaah(h.jenis_hewan)
    })
  }

  /** Yang terjadi pada uang bila jamaah ini dihapus: di Sapi B biaya satu sapi dipegang satu nama, jadi pindah ke nama berikutnya. */
  function dampakHapus(j: Jamaah) {
    const h = hewan.find((x) => x.id === j.id_hewan)
    const lain = h && kelompokHewan(h) === 'SAPI-B' && (j.nominal_tagihan > 0 || j.nominal_terbayar > 0)
      ? getJamaahFor(h.id).filter((x) => x.id !== j.id).sort((a, b) => (a.kode_jamaah ?? '~').localeCompare(b.kode_jamaah ?? '~')) : []
    if (lain[0]) return `Tagihan ${rupiah(j.nominal_tagihan)} dan pembayaran ${rupiah(j.nominal_terbayar)} sapi ini dipindahkan ke ${lain[0].nama_lengkap}. Total kas tidak berubah.`
    return j.nominal_terbayar > 0 && `Total kas berkurang ${rupiah(j.nominal_terbayar)}, yaitu uang yang sudah dibayar jamaah ini.`
  }

  // ── Kambing lain untuk tukar nomor ──
  function getTukarOptions(sumber: Hewan) {
    return hewan.filter((h) => h.id !== sumber.id && h.jenis_hewan === 'KAMBING' && bisaTerimaJamaah(h.status))
  }

  // ══════════════════════════════════════════════════════
  // API HANDLERS
  // ══════════════════════════════════════════════════════

  async function handleTambah() {
    const valid = jamaahForms.filter((j) => j.nama_lengkap.trim())
    if (!valid.length) { toast.error('Minimal 1 nama jamaah wajib diisi'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/jamaah', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jenis_hewan: jenisHewan, tipe_sapi: jenisHewan === 'SAPI' ? sapiTipe : null, jamaah: valid, workspace_id: workspaceId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setHewan((p) => [...p, data.hewan])
      setJamaah((p) => [...p, ...data.jamaah])
      toast.success(`${data.hewan.kode_resi} berhasil ditambahkan`)
      router.refresh()
      resetTambah()
    } catch (e) {
      toast.error(pesanError(e, 'Gagal menyimpan'))
    } finally {
      setSaving(false)
    }
  }

  async function handleEditJamaah() {
    if (!selectedJamaah) return
    if (!editForm.nama_lengkap.trim()) { toast.error('Nama lengkap wajib diisi'); return }
    // Pembayaran hanya dikirim bila diubah: edit alamat tidak boleh menimpa pembayaran yang baru dicatat orang lain
    const bayar = Object.fromEntries(Object.entries(editBayar).filter(([k, v]) => v !== selectedJamaah[k as keyof typeof editBayar]))
    const { permintaan_kode = [], ...isi } = editForm
    const lama = (permintaan[selectedJamaah.id] ?? []).map((p) => p.kode_item)
    const samaPermintaan = lama.length === permintaan_kode.length && lama.every((k) => permintaan_kode.includes(k))
    setSaving(true)
    try {
      const res = await fetch('/api/jamaah', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: selectedJamaah.id, ...isi, ...bayar, ...(!samaPermintaan && { permintaan_kode }) }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setJamaah((p) => p.map((j) => j.id === data.jamaah.id ? data.jamaah : j))
      toast.success('Data jamaah diperbarui')
      router.refresh()
      setModal(null); setSelectedJamaah(null)
    } catch (e) {
      toast.error(pesanError(e, 'Gagal memperbarui'))
    } finally {
      setSaving(false)
    }
  }

  async function handleHapusJamaah() {
    if (!selectedJamaah) return
    setSaving(true)
    try {
      const res = await fetch(`/api/jamaah?id=${selectedJamaah.id}`, { method: 'DELETE' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setJamaah((p) => p.filter((j) => j.id !== selectedJamaah.id))
      toast.success(`${selectedJamaah.nama_lengkap} dihapus dari daftar${data.dipindah_ke ? `. Biaya sapinya pindah ke ${data.dipindah_ke.nama}` : ''}`)
      router.refresh()
      setModal(null); setSelectedJamaah(null)
    } catch (e) {
      toast.error(pesanError(e, 'Gagal menghapus jamaah'))
    } finally {
      setSaving(false)
    }
  }

  async function handleHapusHewan() {
    if (!selectedHewan) return
    setSaving(true)
    try {
      const res = await fetch(`/api/hewan?id=${selectedHewan.id}`, { method: 'DELETE' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setHewan((p) => p.filter((h) => h.id !== selectedHewan.id))
      setJamaah((p) => p.filter((j) => j.id_hewan !== selectedHewan.id))
      if (expandedId === selectedHewan.id) setExpandedId(null)
      toast.success(`${data.kode_resi} dan semua jamaahnya dihapus`)
      router.refresh()
      setModal(null); setSelectedHewan(null)
    } catch (e) {
      toast.error(pesanError(e, 'Gagal menghapus hewan'))
    } finally {
      setSaving(false)
    }
  }

  async function handlePindahJamaah() {
    if (!selectedJamaah || !selectedHewan || !pindahTargetId) {
      toast.error('Pilih hewan tujuan terlebih dahulu'); return
    }
    setSaving(true)
    try {
      const res = await fetch('/api/jamaah', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_jamaah: selectedJamaah.id, id_hewan_baru: pindahTargetId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setJamaah((p) => p.map((j) => j.id === data.jamaah.id ? data.jamaah : j))
      toast.success(`${selectedJamaah.nama_lengkap} dipindah ke ${data.kode_resi_baru}`)
      router.refresh()
      setModal(null); setSelectedJamaah(null); setSelectedHewan(null); setPindahTargetId('')
    } catch (e) {
      toast.error(pesanError(e, 'Gagal memindahkan jamaah'))
    } finally {
      setSaving(false)
    }
  }

  async function handleTambahKeHewan() {
    if (!selectedHewan) return
    if (!tambahKeHewanForm.nama_lengkap.trim()) { toast.error('Nama lengkap wajib diisi'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/jamaah', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_hewan: selectedHewan.id, jamaah: [tambahKeHewanForm] }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setJamaah((p) => [...p, ...data.jamaah])
      toast.success(`${tambahKeHewanForm.nama_lengkap} ditambahkan ke ${selectedHewan.kode_resi}`)
      router.refresh()
      setModal(null); setSelectedHewan(null); setTambahKeHewanForm(EMPTY_JAMAAH)
    } catch (e) {
      toast.error(pesanError(e, 'Gagal menambah jamaah'))
    } finally {
      setSaving(false)
    }
  }

  async function handleTukarKambing() {
    if (!selectedHewan || !pindahTargetId) { toast.error('Pilih kambing tujuan'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/hewan', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_hewan_a: selectedHewan.id, id_hewan_b: pindahTargetId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      // Swap id_hewan di state jamaah lokal
      setJamaah((prev) => prev.map((j) => {
        if (data.ids_moved_to_b.includes(j.id)) return { ...j, id_hewan: pindahTargetId }
        if (data.ids_moved_to_a.includes(j.id)) return { ...j, id_hewan: selectedHewan.id }
        return j
      }))
      toast.success(`Nomor ditukar: ${data.swap}`)
      router.refresh() // kode jamaah mengikuti hewan barunya
      setModal(null); setSelectedHewan(null); setPindahTargetId('')
    } catch (e) {
      toast.error(pesanError(e, 'Gagal menukar nomor'))
    } finally {
      setSaving(false)
    }
  }

  // ── Hapus Semua ────────────────────────────────────────────────────────
  async function handleHapusSemua() {
    setSaving(true)
    try {
      const res = await fetch('/api/hewan/clear', { method: 'DELETE' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast.success(`${data.deleted} hewan & ${data.jamaahDeleted} jamaah berhasil dihapus`)
      router.refresh()
      setHewan([])
      setJamaah([])
      setModal(null)
      setKonfirmasiHapus('')
    } catch (e) {
      toast.error(pesanError(e, 'Gagal menghapus data'))
    } finally {
      setSaving(false)
    }
  }

  async function copyKode(kodePublik: string) {
    if (await salin(kodePublik)) toast.success('Kode lacak disalin!')
  }

  const tutup = () => setModal(null)
  const batal = <button type="button" onClick={tutup} className={TOMBOL.sekunder}>Batal</button>
  const kodeBaru = jenisHewan === 'KAMBING' ? nextKodeKambing : sapiTipe === 'B' ? nextKodeSapiB : nextKodeSapiA

  return (
    <div className="animate-slide-up space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className={`${JUDUL} min-w-0 flex-1`}>Data Hewan Qurban</h1>
        {userRole === 'SUPER_ADMIN' && (
          <details className="relative sm:order-last"
            onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.open = false }}
            onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false }}>
            <summary aria-label="Aksi lainnya" className={`${TOMBOL_IKON} list-none border border-line-strong bg-surface [&::-webkit-details-marker]:hidden`}>
              <MoreHorizontal size={18} aria-hidden />
            </summary>
            <div className="absolute right-0 top-full z-20 mt-1.5 rounded-xl border border-line-strong bg-surface p-1 shadow-(--shadow-modal)">
              <button type="button" onClick={() => { setKonfirmasiHapus(''); setModal('hapusSemua') }}
                className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 whitespace-nowrap rounded-lg px-3.5 text-sm font-semibold text-gagal hover:bg-gagal-soft">
                <Trash2 size={16} aria-hidden /> Hapus Semua
              </button>
            </div>
          </details>
        )}
        <div className="flex w-full gap-2 sm:w-auto">
          <button type="button" aria-label="Cetak" onClick={() => setModal('cetakPicker')} className={`${TOMBOL.sekunder} order-last px-3 sm:order-none`}>
            <Printer size={16} aria-hidden /><span className="hidden sm:inline">Cetak</span>
          </button>
          {bisaUbah && <>
            <button type="button" onClick={() => setModal('import')} className={`${TOMBOL.sekunder} px-3`}>
              <Upload size={16} aria-hidden className="max-sm:hidden" /><span>Import<span className="max-sm:sr-only"> Excel</span></span>
            </button>
            <button type="button" onClick={() => setModal('tambah')} className={`${TOMBOL.utama} order-first flex-1 whitespace-nowrap px-3 sm:order-none`}>
              <Plus size={16} aria-hidden /> Tambah Kelompok
            </button>
          </>}
        </div>
      </div>

      <Strip data={[
        { label: 'Periode Aktif', nilai: periode.tahun, warna: 'var(--primary-text)' },
        { label: 'Total', nilai: hewan.length },
        { label: 'Sapi', nilai: hewan.filter((h) => h.jenis_hewan === 'SAPI').length },
        { label: 'Kambing', nilai: hewan.filter((h) => h.jenis_hewan === 'KAMBING').length },
        { label: 'Siap Distribusi', nilai: hewan.filter((h) => h.status === 'SELESAI').length, warna: 'var(--selesai)' },
      ]} />
      {hewan.length > 0 && <RingkasBayar jamaah={jamaah} bisaEkspor={bisaUbah} />}
      {hewan.length > 0 && (
        <button type="button" onClick={() => setModal('kuota')} className={`${TOMBOL.sekunder} w-full sm:w-auto`}>
          <ListOrdered size={16} aria-hidden /> Kuota &amp; Antrean Permintaan
          {jumlahCadangan > 0 && <span className={`${LENCANA} border-(--proses-line) bg-(--proses-soft) text-(--proses)`}>{jumlahCadangan} cadangan</span>}
        </button>
      )}

      {hewan.length === 0 ? (
        <section className={`${KARTU} px-4 py-8 text-center sm:px-8`}>
          <h2 className="text-lg font-bold text-heading">Belum ada hewan qurban</h2>
          {bisaUbah ? <>
            <p className="mt-1 text-sm text-muted">Pilih cara mengisi data periode ini.</p>
            <div className="mx-auto mt-5 grid max-w-2xl gap-3 text-left sm:grid-cols-2">
              {([
                { modal: 'import', Icon: FileSpreadsheet, judul: 'Import dari Excel', isi: 'Sudah punya daftar pendaftar di Excel atau Google Forms.' },
                { modal: 'tambah', Icon: Plus, judul: '+ Tambah Kelompok Pertama', isi: 'Isi satu hewan beserta nama jamaahnya secara manual.' },
              ] as const).map(({ modal: m, Icon, judul, isi }) => (
                <button key={m} type="button" onClick={() => setModal(m)}
                  className="cursor-pointer rounded-xl border border-primary-line bg-primary-soft p-4 text-left hover:border-primary">
                  <Icon size={22} aria-hidden className="text-primary-text" />
                  <span className="mt-2 block text-sm font-bold text-primary-text">{judul}</span>
                  <span className="mt-1 block text-sm text-body">{isi}</span>
                </button>
              ))}
            </div>
          </> : <p className="mt-1 text-sm text-muted">Data akan tampil setelah panitia mengisinya.</p>}
        </section>
      ) : <>
        <div className="flex flex-col gap-2 lg:flex-row">
          <div className="flex flex-1 gap-2">
            <KotakCari label="Cari kode / nama" nilai={search} onUbah={setSearch} />
            <div className="w-36 flex-shrink-0 sm:w-48">
              <CustomSelect label="Status" value={filterStatus} options={PILIHAN_STATUS}
                onChange={(v) => setFilterStatus(v as typeof filterStatus)} />
            </div>
          </div>
          <PilihJenis nilai={filterTipe} onPilih={setFilterTipe} jumlah={(f) => hewan.filter((h) => cocokJenis(h, f)).length} />
        </div>
        <PilihPenerimaan daftar={hewan} nilai={filterTiba} onPilih={setFilterTiba} />

        {filtered.length === 0 && (
          <div className={`${KARTU} px-4 py-10 text-center`}>
            <p className="text-sm text-muted">Tidak ada hewan yang cocok dengan pencarian atau filter ini.</p>
            <button type="button" onClick={() => { setSearch(''); setFilterTipe('SEMUA'); setFilterStatus('SEMUA'); setFilterTiba('SEMUA') }} className={`${TOMBOL.sekunder} mt-3`}>
              Hapus Filter
            </button>
          </div>
        )}

        <ul className="space-y-2">
          {paginated.map((h) => {
            const sg = STATUS_CONFIG[h.status]
            const jList = getJamaahFor(h.id)
            const maks = getMaxJamaah(h.jenis_hewan)
            const terbuka = expandedId === h.id
            const sapi = h.jenis_hewan === 'SAPI'
            return (
              <li key={h.id} className={`${KARTU} ${terbuka ? 'border-primary-line' : ''}`}>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 pl-4 pr-2">
                  <p className="min-w-0 flex-1 whitespace-nowrap">
                    <span className="font-mono text-[15px] font-extrabold text-heading">{h.kode_resi}</span>
                    <span className="ml-2 text-xs text-muted">{sapi ? 'Sapi' : 'Kambing'}</span>
                  </p>
                  <span className={`${LENCANA} mr-2 md:mr-0`} style={{ background: sg.bg, color: sg.color, borderColor: sg.border }}>{sg.labelShort}</span>
                  <span aria-hidden className="h-0 basis-full md:hidden" />
                  <div className="flex flex-1 items-center gap-2.5 md:w-44 md:flex-none">
                    <div aria-hidden className="h-1.5 max-w-24 flex-1 overflow-hidden rounded-full bg-surface-3">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${(jList.length / maks) * 100}%` }} />
                    </div>
                    <span className="whitespace-nowrap text-xs font-semibold text-body">{jList.length}/{maks} Slot</span>
                  </div>
                  <button type="button" aria-expanded={terbuka} aria-controls={`jamaah-${h.id}`} onClick={() => setExpandedId(terbuka ? null : h.id)}
                    className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-primary-text hover:bg-primary-soft">
                    {bisaUbah ? 'Kelola' : 'Lihat'} Jamaah<span className="sr-only"> {h.kode_resi}</span>
                    <ChevronDown size={16} aria-hidden className={`transition-transform ${terbuka ? 'rotate-180' : ''}`} />
                  </button>
                  {bolehCheckIn(permissions, h.status) && (
                    <button type="button" className={`${h.status === 'TERDAFTAR' ? TOMBOL.utama : TOMBOL.sekunder} px-3`}
                      onClick={() => { setSelectedHewan(h); setModal('checkIn') }}>
                      <ClipboardCheck size={16} aria-hidden /> {h.status === 'TERDAFTAR' ? <span>Check-In<span className="max-sm:sr-only"> Tiba</span></span> : <span className="sr-only">Ubah check-in</span>}
                      <span className="sr-only">{h.kode_resi}</span>
                    </button>
                  )}
                  <div className="basis-full pb-1 pr-2 empty:hidden"><LencanaPenerimaan hewan={h} /></div>
                </div>

                {terbuka && (
                  <div id={`jamaah-${h.id}`} className="rounded-b-2xl border-t border-line bg-surface-2 p-3">
                    <div className="mb-3 flex flex-wrap gap-2">
                      <button type="button" onClick={() => copyKode(h.kode_publik)} className={`${TOMBOL.sekunder} px-3`}>
                        <Copy size={16} aria-hidden /><span className="sr-only">Salin kode lacak</span>
                        <span className="font-mono">{h.kode_publik}</span>
                      </button>
                      {bisaUbah && jList.length < maks && bisaTerimaJamaah(h.status) && (
                        <button type="button" className={`${TOMBOL.sekunder} px-3`}
                          onClick={() => { setSelectedHewan(h); setTambahKeHewanForm(EMPTY_JAMAAH); setModal('tambahKeHewan') }}>
                          <Plus size={16} aria-hidden /> Tambah Jamaah
                        </button>
                      )}
                      {bisaUbah && !sapi && bisaTerimaJamaah(h.status) && (
                        <button type="button" className={`${TOMBOL.sekunder} px-3`}
                          onClick={() => { setSelectedHewan(h); setPindahTargetId(''); setModal('tukarKambing') }}>
                          <ArrowRightLeft size={16} aria-hidden /> Tukar Nomor
                        </button>
                      )}
                      {bisaUbah && (
                        <button type="button" onClick={() => { setSelectedHewan(h); setModal('hapusHewan') }} className={`${TOMBOL.bahayaLembut} px-3 sm:ml-auto`}>
                          <Trash2 size={16} aria-hidden /> Hapus Hewan
                        </button>
                      )}
                    </div>
                    {jList.length === 0 && <p className="py-3 text-center text-sm text-muted">Belum ada jamaah</p>}
                    <ol className="grid gap-2 lg:grid-cols-2">
                      {jList.map((j, i) => (
                        <li key={j.id} className="flex items-start gap-2 rounded-xl border border-line bg-surface py-1.5 pl-3 pr-1">
                          <div className="min-w-0 flex-1 py-1.5">
                            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-heading">
                              {nomorJamaah(j, i)}. {j.nama_lengkap} <LencanaBayar bayar={j} />
                            </p>
                            {j.atas_nama && <p className="text-xs text-muted">a.n. {j.atas_nama}</p>}
                            {j.no_hp && <p className="mt-1 flex items-center gap-1.5 text-xs text-muted"><Phone size={12} aria-hidden className="flex-shrink-0" /> {j.no_hp}</p>}
                            {j.alamat_lengkap && <p className="mt-0.5 flex items-start gap-1.5 text-xs text-muted"><MapPin size={12} aria-hidden className="mt-0.5 flex-shrink-0" /> <span className="line-clamp-2">{j.alamat_lengkap}</span></p>}
                            {j.metode_ambil !== 'DIANTAR' && <p className="mt-1 text-xs font-semibold text-primary-text">{METODE_AMBIL[j.metode_ambil].label}</p>}
                            <LencanaPermintaan daftar={permintaan[j.id]} />
                            {j.catatan_khusus && <p className="mt-1 break-words text-xs font-semibold text-(--proses)">Catatan: {j.catatan_khusus}</p>}
                          </div>
                          {bisaUbah && (
                            <div className="flex">
                              <button type="button" aria-label={`Edit ${j.nama_lengkap}`} className={TOMBOL_IKON} onClick={() => {
                                setSelectedJamaah(j)
                                setSelectedHewan(h)
                                setEditForm({ nama_lengkap: j.nama_lengkap, atas_nama: j.atas_nama ?? '', no_hp: j.no_hp ?? '', alamat_lengkap: j.alamat_lengkap ?? '', metode_ambil: j.metode_ambil, catatan_khusus: j.catatan_khusus ?? '', permintaan_kode: (permintaan[j.id] ?? []).map((p) => p.kode_item) })
                                setEditBayar({ nominal_tagihan: j.nominal_tagihan, nominal_terbayar: j.nominal_terbayar, status_bayar: j.status_bayar })
                                setModal('editJamaah')
                              }}><Pencil size={16} aria-hidden /></button>
                              {sapi && (
                                <button type="button" aria-label={`Pindahkan ${j.nama_lengkap} ke sapi lain`} className={TOMBOL_IKON} onClick={() => {
                                  setSelectedJamaah(j)
                                  setSelectedHewan(h)
                                  setPindahTargetId('')
                                  setModal('pindahJamaah')
                                }}><ArrowRightLeft size={16} aria-hidden /></button>
                              )}
                              <button type="button" aria-label={`Hapus ${j.nama_lengkap}`} className={`${TOMBOL_IKON} text-gagal`}
                                onClick={() => { setSelectedJamaah(j); setModal('hapusJamaah') }}><Trash2 size={16} aria-hidden /></button>
                            </div>
                          )}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </li>
            )
          })}
        </ul>

        <Paginasi total={filtered.length} halaman={page} perHalaman={perPage} pilihan={[10, 20, 50, 0]} satuan="hewan"
          onHalaman={setPage} onPerHalaman={(n) => { setPerPage(n); setPage(1) }} />
      </>}

      {modal === 'tambah' && (
        <Modal kunci judul="Tambah Kelompok Hewan" keterangan="Pilih jenis hewan, lalu isi nama jamaahnya" lebar="max-w-lg" onClose={resetTambah}
          kaki={<>
            <button type="button" onClick={resetTambah} className={TOMBOL.sekunder}>Batal</button>
            <button type="button" onClick={handleTambah} disabled={saving} className={TOMBOL.utama}>{saving ? 'Menyimpan...' : 'Simpan Kelompok'}</button>
          </>}>
          <div role="group" aria-label="Jenis hewan" className="grid grid-cols-3 gap-2">
            {PILIHAN_KELOMPOK.map(({ jenis, tipe, label, sub }) => {
              const aktif = jenisHewan === jenis && sapiTipe === tipe
              return (
                <button key={label} type="button" aria-pressed={aktif}
                  onClick={() => {
                    // Pilihan bagian sapi belum tentu ada untuk kambing
                    if (jenis !== jenisHewan) setJamaahForms((p) => p.map((j) => ({ ...j, permintaan_kode: [] })))
                    setJenisHewan(jenis); setSapiTipe(tipe)
                    // Nama yang sudah diketik tetap ada; kambing hanya memuat satu orang
                    setJamaahForms((p) => p.slice(0, getMaxJamaah(jenis)))
                  }}
                  className={`min-h-11 cursor-pointer rounded-xl border px-1.5 py-2.5 text-center text-xs ${aktif
                    ? 'border-primary-line bg-primary-soft text-primary-text' : 'border-line-strong bg-surface text-body hover:bg-surface-2'}`}>
                  <span className="block text-sm font-bold">{label}</span>{sub}
                </button>
              )
            })}
          </div>
          <p className="my-3 rounded-xl border border-primary-line bg-primary-soft px-3.5 py-2.5 text-xs text-primary-text">
            Kode otomatis: <strong className="font-mono">{kodeBaru}</strong> · maks. {maxJamaah} jamaah
          </p>
          <div className="space-y-3">
            {jamaahForms.map((j, idx) => (
              <fieldset key={idx} className="rounded-xl border border-line px-3.5 pb-3.5">
                <legend className="px-1.5 text-sm font-bold text-heading">Jamaah {idx + 1}</legend>
                <FormJamaah nilai={j} chip={chipPanitia(aturan, jenisHewan)} onUbah={(isi) => updateForm(idx, isi)} />
                {jamaahForms.length > 1 && (
                  <button type="button" onClick={() => setJamaahForms((p) => p.filter((_, i) => i !== idx))} className={`${TOMBOL.bahayaLembut} mt-3 w-full`}>
                    Hapus Jamaah {idx + 1}
                  </button>
                )}
              </fieldset>
            ))}
            {jamaahForms.length < maxJamaah && (
              <button type="button" onClick={() => setJamaahForms((p) => [...p, { ...EMPTY_JAMAAH }])} className={`${TOMBOL.sekunder} w-full border-dashed`}>
                <Plus size={16} aria-hidden /> Tambah Jamaah ({jamaahForms.length}/{maxJamaah})
              </button>
            )}
          </div>
        </Modal>
      )}

      {modal === 'checkIn' && selectedHewan && (
        <CheckInModal hewan={selectedHewan} onClose={tutup} onSimpan={(baru) => setHewan((p) => p.map((h) => h.id === baru.id ? baru : h))} />
      )}

      {modal === 'editJamaah' && selectedJamaah && (
        <Modal kunci judul="Edit Jamaah" keterangan={`${selectedHewan?.kode_resi} · ${selectedJamaah.kode_jamaah ?? ''}`} onClose={tutup}
          kaki={<>{batal}<button type="button" onClick={handleEditJamaah} disabled={saving || !!galatPembayaran || editBayar.nominal_tagihan > MAX_RUPIAH} className={TOMBOL.utama}>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</button></>}>
          <FormJamaah nilai={editForm} chip={chipPanitia(aturan, selectedHewan?.jenis_hewan ?? 'SAPI', (permintaan[selectedJamaah.id] ?? []).map((p) => p.kode_item))} onUbah={(isi) => setEditForm((p) => ({ ...p, ...isi }))} />
          <FormBayar nilai={editBayar} asal={selectedJamaah} galat={galatPembayaran} onUbah={setEditBayar} diverifikasiOleh={selectedJamaah.diverifikasi_oleh} />
        </Modal>
      )}

      {modal === 'tambahKeHewan' && selectedHewan && (
        <Modal kunci judul="Tambah Jamaah" onClose={tutup}
          keterangan={`${selectedHewan.kode_resi} · sisa ${getMaxJamaah(selectedHewan.jenis_hewan) - getJamaahFor(selectedHewan.id).length} slot`}
          kaki={<>{batal}<button type="button" onClick={handleTambahKeHewan} disabled={saving} className={TOMBOL.utama}>{saving ? 'Menyimpan...' : 'Tambahkan'}</button></>}>
          <FormJamaah nilai={tambahKeHewanForm} chip={chipPanitia(aturan, selectedHewan.jenis_hewan)} onUbah={(isi) => setTambahKeHewanForm((p) => ({ ...p, ...isi }))} />
        </Modal>
      )}

      {modal === 'pindahJamaah' && selectedJamaah && selectedHewan && (
        <Modal judul="Pindah Jamaah" keterangan={`${selectedJamaah.nama_lengkap}, sekarang di ${selectedHewan.kode_resi}`} onClose={tutup}
          kaki={<>{batal}<button type="button" onClick={handlePindahJamaah} disabled={saving || !pindahTargetId} className={TOMBOL.utama}>{saving ? 'Memindahkan...' : 'Pindahkan'}</button></>}>
          <p className="mb-3 text-sm text-muted">Pilih {kelompokHewan(selectedHewan) === 'SAPI-B' ? 'Sapi B' : 'Sapi A'} tujuan yang belum disembelih dan masih punya slot:</p>
          <PilihHewan daftar={getPindahOptions(selectedHewan)} nilai={pindahTargetId} onPilih={setPindahTargetId}
            info={(h) => `${getJamaahFor(h.id).length}/${getMaxJamaah(h.jenis_hewan)} terisi`} kosong="Tidak ada sapi setipe yang belum disembelih dan masih punya slot" />
        </Modal>
      )}

      {modal === 'tukarKambing' && selectedHewan && (
        <Modal judul="Tukar Nomor Kambing" onClose={tutup}
          keterangan={`${selectedHewan.kode_resi} · ${getJamaahFor(selectedHewan.id).map((j) => j.nama_lengkap).join(', ') || 'kosong'}`}
          kaki={<>{batal}<button type="button" onClick={handleTukarKambing} disabled={saving || !pindahTargetId} className={TOMBOL.utama}>{saving ? 'Menukar...' : 'Tukar Nomor'}</button></>}>
          <p className="mb-3 text-sm text-muted">Pilih kambing untuk bertukar jamaah:</p>
          <PilihHewan daftar={getTukarOptions(selectedHewan)} nilai={pindahTargetId} onPilih={setPindahTargetId}
            info={(h) => getJamaahFor(h.id).map((j) => j.nama_lengkap).join(', ') || 'kosong'} kosong="Tidak ada kambing lain yang belum disembelih" />
        </Modal>
      )}

      {modal === 'hapusJamaah' && selectedJamaah && (
        <Modal judul="Hapus Jamaah?" onClose={tutup}
          kaki={<>{batal}<button type="button" onClick={handleHapusJamaah} disabled={saving} className={TOMBOL.bahaya}>{saving ? 'Menghapus...' : 'Ya, Hapus'}</button></>}>
          <p className="text-sm"><strong className="text-gagal">{selectedJamaah.nama_lengkap}</strong> akan dihapus dari daftar. Tindakan ini tidak dapat dibatalkan.</p>
          {dampakHapus(selectedJamaah) && <p role="alert" className="mt-3 rounded-xl border border-(--proses-line) bg-(--proses-soft) px-3.5 py-3 text-sm font-semibold text-(--proses)">{dampakHapus(selectedJamaah)}</p>}
        </Modal>
      )}

      {modal === 'hapusHewan' && selectedHewan && (
        <Modal judul="Hapus Hewan Ini?" onClose={tutup}
          kaki={<>{batal}<button type="button" onClick={handleHapusHewan} disabled={saving} className={TOMBOL.bahaya}>{saving ? 'Menghapus...' : 'Ya, Hapus'}</button></>}>
          <p className="text-sm">
            <strong className="font-mono text-gagal">{selectedHewan.kode_resi}</strong> beserta <strong>{getJamaahFor(selectedHewan.id).length} jamaah</strong> di dalamnya akan dihapus. Tindakan ini tidak dapat dibatalkan.
          </p>
          {hitungBayar(getJamaahFor(selectedHewan.id)).terbayar > 0 && (
            <p role="alert" className="mt-3 rounded-xl border border-(--proses-line) bg-(--proses-soft) px-3.5 py-3 text-sm font-semibold text-(--proses)">
              Total kas berkurang {rupiah(hitungBayar(getJamaahFor(selectedHewan.id)).terbayar)}, yaitu uang yang sudah dibayar jamaah hewan ini.
            </p>
          )}
          {selectedHewan.status !== 'TERDAFTAR' && (
            <p role="alert" className="mt-3 rounded-xl border border-(--proses-line) bg-(--proses-soft) px-3.5 py-3 text-sm font-semibold text-(--proses)">
              Hewan ini mungkin sudah diberi nametag/tag PVC fisik. Yakin hapus?
              <span className="mt-1 block font-normal">Nomor {selectedHewan.kode_resi} akan dipakai lagi oleh hewan berikutnya. Lepas dan buang tag lamanya.</span>
            </p>
          )}
        </Modal>
      )}

      {modal === 'hapusSemua' && (
        <Modal judul="Hapus Semua Data" onClose={tutup}
          kaki={<>{batal}<button type="button" onClick={handleHapusSemua} disabled={saving || konfirmasiHapus !== 'HAPUS SEMUA'} className={TOMBOL.bahaya}>{saving ? 'Menghapus...' : 'Hapus Semua Data'}</button></>}>
          <p className="mb-4 rounded-xl border border-(--gagal-line) bg-gagal-soft px-3.5 py-3 text-sm text-gagal">
            Seluruh hewan dan jamaah pada periode aktif akan <strong>dihapus permanen</strong>.
            Gunakan hanya jika import salah dan perlu diulang dari awal.
          </p>
          <Isian label="Ketik HAPUS SEMUA untuk konfirmasi" value={konfirmasiHapus} onChange={(e) => setKonfirmasiHapus(e.target.value)} autoComplete="off" />
        </Modal>
      )}

      {modal === 'kuota' && <PanelKuota bisaUbah={bisaUbah} onBerubah={() => router.refresh()} onClose={tutup} />}
      {modal === 'cetakPicker' && <CetakPickerModal onPilih={setModal} onClose={tutup} />}
      {modal === 'label' && <LabelPVCModal data={cetakData} onClose={tutup} onBack={() => setModal('cetakPicker')} />}
      {modal === 'tag' && <TagHewanModal data={cetakData} onClose={tutup} onBack={() => setModal('cetakPicker')} />}
      {modal === 'marbot' && <MarbotModal data={cetakData} namaWorkspace={namaWorkspace} onClose={tutup} onBack={() => setModal('cetakPicker')} />}
      {modal === 'penyembelihan' && <PenyembelihanModal data={cetakData} onClose={tutup} onBack={() => setModal('cetakPicker')} />}
      {modal === 'import' && <ImportModal onClose={tutup} onSuccess={() => router.refresh()} />}
    </div>
  )
}
