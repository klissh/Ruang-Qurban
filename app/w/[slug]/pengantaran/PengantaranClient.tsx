'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { AlertTriangle, ArrowRight, ChevronDown, Clock, MapPin, MessageCircle, Phone, UserCheck } from 'lucide-react'
import { METODE_AMBIL, STATUS_ANTAR_CONFIG } from '@/lib/statusLabels'
import { ALASAN_GAGAL, alasanBaku, cocokPengantaran, hpUntukTautan } from '@/lib/lapangan'
import { labelPaket } from '@/lib/paket'
import type { StatusAntar, JenisHewan, Kurir, MetodeAmbil, Paket, PermintaanTampil } from '@/types'
import RiwayatAntar from './RiwayatAntar'
import { CustomSelect } from '@/components/ui/CustomSelect'
import MemuatModal from '@/components/ui/MemuatModal'
import LencanaPermintaan from '@/components/permintaan/LencanaPermintaan'
import Modal from '@/components/ui/Modal'
import Strip from '@/components/ui/Strip'
import { BarisChip, BilahMassal, Centang, Isian, KotakCari, Paginasi, PilihPaket, TombolScan } from '@/components/ui/kontrol'
import { JUDUL, KARTU, LABEL, LENCANA, TOMBOL } from '@/components/ui/gaya'
import { useDiBrowser } from '@/lib/useDiBrowser'
import { pesanError } from '@/lib/errors'
import { useWorkspace } from '@/context/WorkspaceContext'

// Kamera dan pembaca QR baru diunduh saat tombol Scan ditekan
const ScanAntar = dynamic(() => import('@/components/scan/ScanAntar'), { ssr: false, loading: MemuatModal })

interface HewanRef { id: string; kode_resi: string; jenis_hewan: JenisHewan; id_paket: string; status: string }
interface JamaahItem {
  id: string; nama_lengkap: string; atas_nama: string | null
  no_hp: string | null; alamat_lengkap: string | null
  kode_jamaah: string | null; status_antar: StatusAntar
  waktu_antar: string | null; diantar_oleh: string | null
  keterangan_gagal: string | null
  metode_ambil: MetodeAmbil; catatan_khusus: string | null; permintaan?: PermintaanTampil[]
  id_hewan: string | null; hewan: HewanRef | HewanRef[] | null
}
function getHewan(j: JamaahItem): HewanRef | null {
  if (!j.hewan) return null
  return Array.isArray(j.hewan) ? (j.hewan[0] ?? null) : j.hewan
}

const STATUS_ORDER: StatusAntar[] = ['BELUM_DIANTAR', 'SEDANG_DIANTAR', 'SUDAH_DIANTAR', 'GAGAL_DIANTAR']

const METODE: MetodeAmbil[] = ['DIANTAR', 'AMBIL_SENDIRI', 'DISEDEKAHKAN']

const waktu = (iso: string) =>
  new Date(iso).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })

interface IsiModal {
  /** Data saat formulir dibuka: jadi syarat simpan, supaya perubahan petugas lain tidak tertimpa */
  dipilih: JamaahItem[]
  statusAntar: StatusAntar
  kurir: string
  kurirAwal: string
  keterangan: string
  koreksi: string
  konflik?: string
}

interface Props {
  paket: Paket[]
  jamaahList: JamaahItem[]
  kurirList: Kurir[]
  isSuperAdmin: boolean
}

export default function PengantaranClient({ paket, jamaahList, kurirList, isSuperAdmin }: Props) {
  const router = useRouter()
  const { slug, permissions } = useWorkspace()
  const bisaUbah = permissions.pengantaran === 'full'
  const diBrowser = useDiBrowser()
  const [list, setList] = useState<JamaahItem[]>(jamaahList)
  const [search, setSearch] = useState('')
  const [metode, setMetode] = useState<MetodeAmbil>('DIANTAR')
  const [idPaket, setIdPaket] = useState('SEMUA')
  const [filter, setFilter] = useState<'SEMUA' | StatusAntar>('SEMUA')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(10)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  // Kelompok yang dibuka atau ditutup manual; sisanya mengikuti bukaan bawaan di bawah
  const [bukaan, setBukaan] = useState<Map<string, boolean>>(new Map())
  const [loading, setLoading] = useState(false)
  const [modal, setModal] = useState<IsiModal | null>(null)
  const [scan, setScan] = useState(false)

  // Sync state dengan props baru setelah router.refresh()
  const [propsLama, setPropsLama] = useState(jamaahList)
  if (propsLama !== jamaahList) {
    setPropsLama(jamaahList)
    setList(jamaahList)
  }

  const semetodeSemua = list.filter((j) => j.metode_ambil === metode)
  const hewanDari = (daftar: JamaahItem[]) => daftar.flatMap((j) => getHewan(j) ?? [])
  const semetode = semetodeSemua.filter((j) => idPaket === 'SEMUA' || getHewan(j)?.id_paket === idPaket)
  const jumlah = (s: StatusAntar) => semetode.filter((j) => j.status_antar === s).length
  const cocokCari = semetode.filter((j) => cocokPengantaran(j, getHewan(j)?.kode_resi, search))
  const filtered = cocokCari.filter((j) => filter === 'SEMUA' || j.status_antar === filter)

  const perHewan = new Map<string, { key: string; hewan: HewanRef | null; items: JamaahItem[] }>()
  for (const j of filtered) {
    const h = getHewan(j)
    const key = h?.id ?? j.id_hewan ?? 'lainnya'
    const grup = perHewan.get(key)
    if (grup) grup.items.push(j)
    else perHewan.set(key, { key, hewan: h, items: [j] })
  }
  const groups = [...perHewan.values()].sort((a, b) => (a.hewan?.kode_resi ?? '').localeCompare(b.hewan?.kode_resi ?? ''))

  // Reset ke halaman 1 saat search / filter berubah
  const kunciFilter = `${metode}|${idPaket}|${filter}|${search}`
  const [kunciLama, setKunciLama] = useState(kunciFilter)
  if (kunciLama !== kunciFilter) {
    setKunciLama(kunciFilter)
    setPage(1)
    setBukaan(new Map())
  }
  const halaman = perPage === 0 ? 1 : Math.min(page, Math.max(1, Math.ceil(groups.length / perPage)))
  const paginatedGroups = perPage === 0 ? groups : groups.slice((halaman - 1) * perPage, halaman * perPage)
  // Hasil pencarian atau filter langsung terbuka supaya tombol telepon tidak butuh ketukan tambahan
  const terbukaBawaan = search.trim() !== '' || idPaket !== 'SEMUA' || filter !== 'SEMUA' || metode === 'AMBIL_SENDIRI'

  function toggleSelect(ids: string[], pilih: boolean) {
    setSelected((p) => {
      const n = new Set(p)
      ids.forEach((id) => { if (pilih) n.add(id); else n.delete(id) })
      return n
    })
  }

  const terkunci = (j: JamaahItem) => j.status_antar === 'SUDAH_DIANTAR' && !isSuperAdmin

  function openModal(ids: string[], statusAntar?: StatusAntar) {
    let dipilih = list.filter((j) => ids.includes(j.id))
    if (dipilih.length > 1 && dipilih.some(terkunci)) {
      const boleh = dipilih.filter((j) => !terkunci(j))
      toast.info(`${dipilih.length - boleh.length} jamaah sudah menerima dan dilewati`)
      dipilih = boleh
    }
    if (dipilih.length === 0) return
    // Kurir dan alasan terisi otomatis bila semua yang dipilih nilainya sama
    const sama = (nilai: (string | null)[]) => {
      const unik = [...new Set(nilai.filter(Boolean))]
      return unik.length === 1 ? unik[0] : null
    }
    const kurir = sama(dipilih.map((j) => j.diantar_oleh)) ?? ''
    setModal({
      dipilih,
      statusAntar: statusAntar ?? dipilih[0].status_antar,
      kurir,
      kurirAwal: kurir,
      koreksi: '',
      keterangan: alasanBaku(sama(dipilih.map((j) => j.keterangan_gagal))) ?? '', // tulisan bebas data lama tidak diterima lagi
    })
  }

  async function applyStatus() {
    if (!modal) return
    const { dipilih, statusAntar } = modal
    // Kurir yang tidak disentuh tidak dikirim, supaya pilihan massal tidak menghapus kurir yang berbeda-beda
    const diantar_oleh = modal.kurir === modal.kurirAwal ? undefined : modal.kurir || null
    const keterangan_gagal = statusAntar === 'GAGAL_DIANTAR' ? modal.keterangan || null : null
    // Satu permintaan untuk tiap keadaan awal yang sama
    const perAwal = new Map<string, JamaahItem[]>()
    for (const j of dipilih) {
      const kunci = `${j.status_antar}|${j.diantar_oleh ?? ''}`
      perAwal.set(kunci, [...(perAwal.get(kunci) ?? []), j])
    }
    const berubah = new Map<string, Partial<JamaahItem>>()
    const konflik: string[] = []
    setLoading(true)
    try {
      for (const grup of perAwal.values()) {
        const res = await fetch('/api/pengantaran', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ids: grup.map((j) => j.id), status_antar: statusAntar, diantar_oleh, keterangan_gagal,
            expected_status: grup[0].status_antar, expected_kurir: grup[0].diantar_oleh,
            keterangan: grup[0].status_antar === 'SUDAH_DIANTAR' ? modal.koreksi : undefined,
          }),
        })
        const hasil = await res.json()
        if (res.status === 409) { konflik.push(hasil.error); continue }
        if (!res.ok) throw new Error(hasil.error)
        hasil.updated.forEach((j: JamaahItem) => berubah.set(j.id, j))
        if (hasil.konflik) konflik.push(hasil.konflik)
      }
      if (berubah.size) toast.success(`${berubah.size} jamaah: ${STATUS_ANTAR_CONFIG[statusAntar].label}`)
      setModal(konflik.length ? { ...modal, konflik: konflik.join(' ') } : null)
      setSelected(new Set())
    } catch (e) {
      toast.error(pesanError(e, 'Gagal memperbarui status'))
      // Sebagian sudah tersimpan: isian lama tidak cocok lagi dengan data
      if (berubah.size) setModal(null)
    } finally {
      setList((prev) => prev.map((j) => ({ ...j, ...berubah.get(j.id) })))
      if (berubah.size || konflik.length) router.refresh()
      setLoading(false)
    }
  }

  const satu = modal?.dipilih.length === 1 ? modal.dipilih[0] : null
  const hanyaLihat = satu !== null && terkunci(satu)
  const koreksi = modal?.dipilih.some((j) => j.status_antar === 'SUDAH_DIANTAR') ?? false
  const metodeModal = modal?.dipilih[0].metode_ambil
  // Tanpa kurir hanya ada dua keadaan; status lama yang di luar itu tetap ditampilkan
  const pilihanStatus = STATUS_ORDER.filter((s) => metodeModal === 'DIANTAR' || s === 'BELUM_DIANTAR' || s === 'SUDAH_DIANTAR' || s === modal?.statusAntar)

  // Kurir yang sudah tidak ada di daftar tetap ditawarkan bila masih tercatat pada jamaah ini
  const pilihanKurir = [{ value: '', label: 'Tidak dipilih' }, ...kurirList.map((k) => ({ value: k.nama, label: k.nama + (k.no_hp ? ` (${k.no_hp})` : '') }))]
  if (modal && !pilihanKurir.some((o) => o.value === modal.kurir)) pilihanKurir.push({ value: modal.kurir, label: modal.kurir })
  const pilihanAlasan = [{ value: '', label: 'Tidak dipilih' }, ...ALASAN_GAGAL.map((a) => ({ value: a, label: a }))]

  return (
    <div className={`animate-slide-up space-y-3 ${bisaUbah ? 'pb-20' : ''}`}>
      <div className="flex items-center justify-between gap-3">
        <h1 className={JUDUL}>Pengantaran</h1>
        {isSuperAdmin && (
          <Link href={`/w/${slug}/pengaturan?tab=kurir`} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary-text">
            Kelola Kurir <ArrowRight size={15} aria-hidden />
          </Link>
        )}
      </div>

      <div role="group" aria-label="Metode ambil" className="grid grid-cols-3 rounded-xl border border-line-strong bg-surface p-0.5 lg:max-w-xl">
        {METODE.map((m) => (
          <button key={m} type="button" aria-pressed={metode === m} onClick={() => { setMetode(m); setFilter('SEMUA'); setIdPaket('SEMUA'); setSelected(new Set()) }}
            className={`min-h-11 cursor-pointer rounded-[10px] px-1 text-xs font-semibold sm:text-sm ${metode === m ? 'bg-primary-soft text-primary-text' : 'text-body hover:bg-surface-2'}`}>
            {METODE_AMBIL[m].label} <span className="font-bold">{list.filter((j) => j.metode_ambil === m).length}</span>
          </button>
        ))}
      </div>

      <Strip data={[
        { label: 'Total', nilai: semetode.length },
        { label: 'Belum', nilai: jumlah('BELUM_DIANTAR'), warna: 'var(--idle)' },
        { label: 'Diantar', nilai: jumlah('SEDANG_DIANTAR'), warna: 'var(--proses)' },
        { label: 'Diterima', nilai: jumlah('SUDAH_DIANTAR'), warna: 'var(--selesai)' },
        { label: 'Gagal', nilai: jumlah('GAGAL_DIANTAR'), warna: 'var(--gagal)' },
      ]} />

      <div className="flex">
        <KotakCari label="Cari nama, kode, no. HP, atau alamat" nilai={search} onUbah={setSearch} />
      </div>
      <PilihPaket paket={paket.map((p) => ({ ...p, aktif: false }))} hewan={hewanDari(semetodeSemua)} nilai={idPaket} onPilih={(p) => { setIdPaket(p); setSelected(new Set()) }} />
      <BarisChip label="Status pengantaran" nilai={filter} onPilih={setFilter} pilihan={[
        { key: 'SEMUA', label: 'Semua', jumlah: cocokCari.length },
        ...STATUS_ORDER.map((s) => ({
          key: s, label: STATUS_ANTAR_CONFIG[s].label, jumlah: cocokCari.filter((j) => j.status_antar === s).length, nada: STATUS_ANTAR_CONFIG[s],
        })),
      ]} />

      {groups.length === 0 && (
        <p className={`${KARTU} px-4 py-10 text-center text-sm text-muted`}>
          {list.length === 0
            ? 'Belum ada yang bisa diantar. Jamaah muncul di sini setelah hewannya berstatus Siap Distribusi.'
            : semetodeSemua.length === 0 ? `Tidak ada jamaah dengan metode ${METODE_AMBIL[metode].label}.`
            : 'Tidak ada jamaah yang cocok dengan pencarian atau filter ini.'}
        </p>
      )}

      {paginatedGroups.map(({ key, hewan, items }) => {
        const terbuka = bukaan.get(key) ?? terbukaBawaan
        const ids = items.map((i) => i.id)
        const semua = ids.every((id) => selected.has(id))
        const nama = hewan?.kode_resi ?? 'Tanpa hewan'
        return (
          <section key={key} aria-label={nama} className={KARTU}>
            <div className="flex items-center pl-1">
              {bisaUbah && <Centang label={`Pilih semua jamaah ${nama}`} checked={semua} sebagian={ids.some((id) => selected.has(id))} onChange={() => toggleSelect(ids, !semua)} />}
              <button type="button" aria-expanded={terbuka} aria-controls={`grup-${key}`} onClick={() => setBukaan((p) => new Map(p).set(key, !terbuka))}
                className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-xl px-3 text-left">
                <span className="font-mono text-[15px] font-extrabold text-heading">{nama}</span>
                <span className="text-xs text-muted">{hewan && `${labelPaket(paket.find((p) => p.id === hewan.id_paket) ?? { jenis_hewan: hewan.jenis_hewan, kode_huruf: '' })} · `}{items.length} orang</span>
                <span className="ml-auto flex gap-1">
                  {items.map((j) => <span key={j.id} aria-hidden className="h-2 w-2 rounded-full" style={{ background: STATUS_ANTAR_CONFIG[j.status_antar].dot }} />)}
                </span>
                <ChevronDown size={16} aria-hidden className={`flex-shrink-0 text-muted transition-transform ${terbuka ? 'rotate-180' : ''}`} />
              </button>
            </div>

            {terbuka && (
              <ul id={`grup-${key}`} className="border-t border-line">
                {items.map((j) => {
                  const cfg = STATUS_ANTAR_CONFIG[j.status_antar]
                  const hp = hpUntukTautan(j.no_hp)
                  const serahkan = metode !== 'DIANTAR' && j.status_antar !== 'SUDAH_DIANTAR'
                  return (
                    <li key={j.id} className={`flex flex-col gap-1.5 border-b border-line py-2.5 pr-3 last:rounded-b-2xl last:border-b-0 md:flex-row md:items-center md:gap-4 ${bisaUbah ? 'pl-1' : 'pl-4'} ${selected.has(j.id) ? 'bg-primary-soft' : ''}`}>
                      <div className="flex min-w-0 flex-1 items-start">
                        {bisaUbah && <Centang label={`Pilih ${j.nama_lengkap}`} checked={selected.has(j.id)} onChange={() => toggleSelect([j.id], !selected.has(j.id))} />}
                        <div className="min-w-0 flex-1 py-2">
                          <div className="flex items-start justify-between gap-2 md:justify-start">
                            <p className="min-w-0 text-sm font-semibold text-heading">
                              {j.nama_lengkap}
                              {j.kode_jamaah && <span className="block whitespace-nowrap font-mono text-xs font-medium text-muted md:ml-2 md:inline">{j.kode_jamaah}</span>}
                            </p>
                            <span className={LENCANA} style={{ background: cfg.bg, color: cfg.color, borderColor: cfg.border }}>{cfg.label}</span>
                          </div>
                          {j.atas_nama && <p className="text-xs text-muted">a.n. {j.atas_nama}</p>}
                          <div className="mt-1 flex flex-col gap-0.5 text-xs text-muted sm:flex-row sm:flex-wrap sm:gap-x-4">
                            {j.alamat_lengkap && <p className="flex min-w-0 items-start gap-1.5"><MapPin size={13} aria-hidden className="mt-0.5 flex-shrink-0" /><span className="line-clamp-2">{j.alamat_lengkap}</span></p>}
                            <p className="flex items-center gap-1.5"><Phone size={13} aria-hidden />{j.no_hp || 'Tidak ada nomor HP'}</p>
                            {j.diantar_oleh && <p className="flex items-center gap-1.5"><UserCheck size={13} aria-hidden />{j.diantar_oleh}</p>}
                            {diBrowser && j.waktu_antar && <p className="flex items-center gap-1.5"><Clock size={13} aria-hidden />{waktu(j.waktu_antar)}</p>}
                          </div>
                          <LencanaPermintaan daftar={j.permintaan} />
                          {j.catatan_khusus && (
                            <p className="mt-1.5 break-words rounded-lg border border-(--proses-line) bg-(--proses-soft) px-2 py-1 text-xs font-bold text-(--proses)">Catatan: {j.catatan_khusus}</p>
                          )}
                          {j.status_antar === 'GAGAL_DIANTAR' && (
                            <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-gagal">
                              <AlertTriangle size={13} aria-hidden className="flex-shrink-0" />{j.keterangan_gagal ?? 'Gagal diantar, dikembalikan ke masjid'}
                            </p>
                          )}
                        </div>
                      </div>
                      {(hp || bisaUbah) && (
                        <div className={`flex gap-2 ${bisaUbah ? 'pl-3 md:pl-0' : ''}`}>
                          {hp && <>
                            <a href={`tel:+${hp}`} aria-label={`Telepon ${j.nama_lengkap}`} className={`${TOMBOL.sekunder} min-w-11 px-2.5`}><Phone size={17} aria-hidden /></a>
                            <a href={`https://wa.me/${hp}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${j.nama_lengkap}`} className={`${TOMBOL.sekunder} min-w-11 px-2.5`}>
                              <MessageCircle size={17} aria-hidden /><span className="max-[400px]:hidden md:hidden">WhatsApp</span>
                            </a>
                          </>}
                          {bisaUbah && (
                            <button type="button" onClick={() => openModal([j.id], serahkan ? 'SUDAH_DIANTAR' : undefined)}
                              className={`${terkunci(j) ? TOMBOL.sekunder : TOMBOL.utama} flex-1 whitespace-nowrap px-3`}>
                              {terkunci(j) ? 'Riwayat' : serahkan ? (metode === 'DISEDEKAHKAN' ? 'Tandai Disalurkan' : 'Serahkan') : 'Ubah Status'}<span className="sr-only"> {j.nama_lengkap}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        )
      })}

      <Paginasi total={groups.length} halaman={halaman} perHalaman={perPage} pilihan={[5, 10, 20, 0]} satuan="kelompok"
        onHalaman={setPage} onPerHalaman={(n) => { setPerPage(n); setPage(1) }} />

      <BilahMassal satuan="jamaah" jumlah={selected.size} onBatal={() => setSelected(new Set())} onUbah={() => openModal([...selected])} />

      {bisaUbah && selected.size === 0 && <TombolScan onClick={() => setScan(true)} />}
      {scan && (
        <ScanAntar kurirList={kurirList} onClose={() => setScan(false)}
          onBerubah={(baru) => { setList((p) => p.map((j) => j.id === baru.id ? { ...j, ...baru } : j)); router.refresh() }} />
      )}

      {modal && (
        <Modal judul={hanyaLihat ? 'Detail Pengantaran' : 'Ubah Status Pengantaran'} onClose={() => setModal(null)}
          keterangan={satu ? satu.nama_lengkap : `${modal.dipilih.length} jamaah`}
          kaki={modal.konflik || hanyaLihat ? (
            <button type="button" onClick={() => { if (modal.konflik) router.refresh(); setModal(null) }} className={modal.konflik ? TOMBOL.utama : TOMBOL.sekunder}>
              {modal.konflik ? 'Muat Ulang' : 'Tutup'}
            </button>
          ) : <>
            <button type="button" onClick={() => setModal(null)} className={TOMBOL.sekunder}>Batal</button>
            <button type="button" onClick={applyStatus} disabled={loading || (koreksi && !modal.koreksi.trim())} className={TOMBOL.utama}>{loading ? 'Menyimpan...' : 'Simpan'}</button>
          </>}>
          {satu && <div className="mb-3 empty:hidden"><LencanaPermintaan daftar={satu.permintaan} /></div>}
          {satu?.catatan_khusus && (
            <p className="mb-3 break-words rounded-xl border border-(--proses-line) bg-(--proses-soft) px-3 py-2 text-sm font-bold text-(--proses)">Catatan: {satu.catatan_khusus}</p>
          )}
          {modal.konflik && (
            <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-(--proses-line) bg-(--proses-soft) px-3.5 py-3 text-sm font-semibold text-(--proses)">
              <AlertTriangle size={17} aria-hidden className="mt-0.5 flex-shrink-0" />
              <p className="min-w-0 break-words">{modal.konflik} Data terbaru sedang dimuat.</p>
            </div>
          )}
          {hanyaLihat && <p className="text-sm text-body">Daging sudah diterima. Bila ada yang keliru, minta Super Admin mengoreksinya.</p>}
          {!modal.konflik && !hanyaLihat && <>
          <fieldset>
            <legend className={LABEL}>Status Antar</legend>
            <div className="space-y-2">
              {pilihanStatus.map((s) => {
                const cfg = STATUS_ANTAR_CONFIG[s]
                const aktif = modal.statusAntar === s
                return (
                  <label key={s} htmlFor={`antar-${s}`} style={aktif ? { background: cfg.bg, borderColor: cfg.border, color: cfg.color } : undefined}
                    className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3.5 text-sm font-semibold ${aktif ? '' : 'border-line-strong bg-surface text-body hover:bg-surface-2'}`}>
                    <input id={`antar-${s}`} type="radio" name="status-antar" checked={aktif} onChange={() => setModal({ ...modal, statusAntar: s })}
                      className="h-4 w-4 accent-(--primary-solid)" />
                    {cfg.label}
                  </label>
                )
              })}
            </div>
          </fieldset>
          {metodeModal === 'DIANTAR' && modal.statusAntar !== 'BELUM_DIANTAR' && (
            <div className="mt-4">
              <label htmlFor="antar-kurir" className={LABEL}>Diantar Oleh (opsional)</label>
              <CustomSelect id="antar-kurir" label="Diantar oleh" value={modal.kurir} onChange={(kurir) => setModal({ ...modal, kurir })} options={pilihanKurir} />
            </div>
          )}
          {modal.statusAntar === 'GAGAL_DIANTAR' && (
            <div className="mt-4">
              <label htmlFor="antar-alasan" className={LABEL}>Alasan Gagal (opsional)</label>
              <CustomSelect id="antar-alasan" label="Alasan gagal" value={modal.keterangan} onChange={(keterangan) => setModal({ ...modal, keterangan })}
                options={pilihanAlasan} />
            </div>
          )}
          {koreksi && (
            <div className="mt-4">
              <Isian label="Keterangan Koreksi (wajib)" maxLength={500} petunjuk="Jamaah ini sudah tercatat menerima. Alasannya masuk riwayat."
                value={modal.koreksi} onChange={(e) => setModal({ ...modal, koreksi: e.target.value })} />
            </div>
          )}
          </>}
          {satu && <RiwayatAntar key={modal.konflik ? 'baru' : 'awal'} idJamaah={satu.id} terbuka={hanyaLihat || !!modal.konflik} />}
        </Modal>
      )}
    </div>
  )
}
