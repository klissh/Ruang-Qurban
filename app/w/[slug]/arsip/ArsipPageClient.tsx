'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { toast } from 'sonner'
import { pesanError } from '@/lib/errors'
import { Archive, Plus } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import { Isian } from '@/components/ui/kontrol'
import { JUDUL, KARTU, TOMBOL } from '@/components/ui/gaya'
import type { Periode } from '@/types'

interface Props {
  periodeList: Periode[]
  isSuperAdmin: boolean
  slug: string
}

const namaPeriode = (p: Periode) => p.nama_event ?? `Qurban ${p.tahun}`

export default function ArsipPageClient({ periodeList, isSuperAdmin, slug }: Props) {
  const router = useRouter()
  const [modal, setModal] = useState<'buat' | 'arsipkan' | null>(null)
  const [tahun, setTahun] = useState(new Date().getFullYear() + 1)
  const [namaEvent, setNamaEvent] = useState('')
  const [konfirmasi, setKonfirmasi] = useState('')
  const [saving, setSaving] = useState(false)

  const arsipList = periodeList.filter((p) => p.status === 'arsip')
  const periodeAktif = periodeList.find((p) => p.status === 'aktif') ?? null
  const tahunSah = tahun >= 2020 && tahun <= 2100

  async function handleBuatPeriode() {
    if (!tahunSah) { toast.error('Tahun tidak valid'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/periode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tahun, nama_event: namaEvent.trim() || `Qurban ${tahun}` }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast.success(`Periode ${tahun} berhasil dibuat`)
      setModal(null)
      router.push(`/w/${slug}/hewan`)
      router.refresh()
    } catch (e) {
      toast.error(pesanError(e, 'Gagal membuat periode baru'))
    } finally {
      setSaving(false)
    }
  }

  async function handleArsipkanPeriode() {
    if (konfirmasi !== 'ARSIPKAN') { toast.error('Ketik ARSIPKAN untuk konfirmasi'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/periode/arsipkan', { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast.success('Periode berhasil diarsipkan')
      setModal(null)
      router.refresh()
    } catch (e) {
      toast.error(pesanError(e, 'Gagal mengarsipkan periode'))
    } finally {
      setSaving(false)
    }
  }

  const batal = <button type="button" onClick={() => setModal(null)} className={TOMBOL.sekunder}>Batal</button>

  return (
    <div className="animate-slide-up space-y-4">
      <div>
        <h1 className={JUDUL}>Arsip Periode Qurban</h1>
        <p className="mt-0.5 text-sm text-muted">{arsipList.length} periode terarsip, hanya bisa dilihat</p>
      </div>

      {periodeAktif ? (
        <section className="flex flex-col gap-3 rounded-2xl border border-primary-line bg-primary-soft p-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <h2 className="text-xs font-semibold text-body">Periode Aktif</h2>
            <p className="text-lg font-bold text-primary-text">{namaPeriode(periodeAktif)}</p>
          </div>
          <Link href={`/w/${slug}/hewan`} className={TOMBOL.sekunder}>Buka Data Hewan</Link>
          {isSuperAdmin && (
            <button type="button" onClick={() => { setKonfirmasi(''); setModal('arsipkan') }} className={TOMBOL.peringatan}>
              Tutup &amp; Arsipkan Periode
            </button>
          )}
        </section>
      ) : (
        <section className="flex flex-col gap-3 rounded-2xl border border-(--proses-line) bg-(--proses-soft) p-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-bold text-(--proses)">Tidak ada periode aktif</h2>
            <p className="mt-0.5 text-sm text-body">
              {isSuperAdmin ? 'Buat periode baru untuk mulai mengisi data qurban.' : 'Hubungi Super Admin untuk membuat periode baru.'}
            </p>
          </div>
          {isSuperAdmin && (
            <button type="button" className={TOMBOL.utama}
              onClick={() => { setTahun(new Date().getFullYear() + 1); setNamaEvent(''); setModal('buat') }}>
              <Plus size={16} aria-hidden /> Buat Periode Baru
            </button>
          )}
        </section>
      )}

      {arsipList.length === 0 ? (
        <p className={`${KARTU} px-4 py-10 text-center text-sm text-muted`}>Belum ada periode yang diarsipkan.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {arsipList.map((p) => (
            <li key={p.id} className={`${KARTU} flex items-center gap-3 p-4`}>
              <Archive size={18} aria-hidden className="flex-shrink-0 text-muted" />
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-heading">{namaPeriode(p)}</h3>
                <p className="text-xs text-muted">
                  Tahun {p.tahun}
                  {p.diarsipkan_pada && `, diarsipkan ${new Date(p.diarsipkan_pada).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' })}`}
                </p>
              </div>
              {/* Tombol Buka Kembali ada di halaman detail */}
              <Link href={`/w/${slug}/arsip/${p.tahun}`} className={`${TOMBOL.sekunder} px-3`}>Lihat<span className="sr-only"> arsip {p.tahun}</span></Link>
            </li>
          ))}
        </ul>
      )}

      {modal === 'arsipkan' && periodeAktif && (
        <Modal judul="Tutup & Arsipkan Periode" onClose={() => setModal(null)}
          kaki={<>{batal}<button type="button" onClick={handleArsipkanPeriode} disabled={saving || konfirmasi !== 'ARSIPKAN'} className={TOMBOL.utama}>{saving ? 'Mengarsipkan...' : 'Arsipkan Periode'}</button></>}>
          <p className="mb-4 text-sm">
            Data periode <strong>{namaPeriode(periodeAktif)}</strong> akan dikunci dan hanya bisa dilihat. Super Admin masih bisa membukanya kembali selama belum ada periode aktif lain.
          </p>
          <Isian label="Ketik ARSIPKAN untuk konfirmasi" value={konfirmasi} onChange={(e) => setKonfirmasi(e.target.value)} autoComplete="off" />
        </Modal>
      )}

      {modal === 'buat' && (
        <Modal judul="Buat Periode Baru" keterangan="Periode baru langsung menjadi aktif" onClose={() => setModal(null)}
          kaki={<>{batal}<button type="button" onClick={handleBuatPeriode} disabled={saving || !tahunSah} className={TOMBOL.utama}>{saving ? 'Membuat...' : `Buat Periode ${tahun || ''}`}</button></>}>
          <div className="space-y-4">
            <Isian label="Tahun *" type="number" inputMode="numeric" min={2020} max={2100} value={tahun || ''} onChange={(e) => setTahun(parseInt(e.target.value) || 0)} />
            <Isian label="Nama Event (opsional)" value={namaEvent} onChange={(e) => setNamaEvent(e.target.value)} placeholder={`Qurban ${tahun || ''}`}
              petunjuk={`Bila dikosongkan, namanya "Qurban ${tahun || ''}"`} />
          </div>
        </Modal>
      )}
    </div>
  )
}
