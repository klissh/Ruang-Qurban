'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { pesanError } from '@/lib/errors'
import { nomorJamaah } from '@/lib/lapangan'
import { ArrowLeft, ChevronDown, Lock, MapPin, Phone } from 'lucide-react'
import { cocokPaket } from '@/lib/lapangan'
import { labelPaket } from '@/lib/paket'
import Modal from '@/components/ui/Modal'
import Strip from '@/components/ui/Strip'
import { KotakCari, PilihPaket } from '@/components/ui/kontrol'
import { JUDUL, KARTU, LENCANA, TOMBOL } from '@/components/ui/gaya'
import Link from 'next/link'
import type { Hewan, Jamaah, Paket, Periode, Role } from '@/types'

interface Props {
  periode: Periode
  paket: Paket[]
  hewanList: Omit<Hewan, 'qr_token'>[]
  jamaahList: Omit<Jamaah, 'qr_token'>[]
  userRole: Role
  adaPeriodeAktifLain: boolean
  slug: string
}

export default function ArsipDetailClient({ paket, periode, hewanList, jamaahList, userRole, adaPeriodeAktifLain, slug }: Props) {
  const router = useRouter()
  const [search, setSearch] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [idPaket, setIdPaket] = useState('SEMUA')
  const [showBukaKembali, setShowBukaKembali] = useState(false)
  const [saving, setSaving] = useState(false)

  const getJamaahFor = (idHewan: string) => jamaahList.filter((j) => j.id_hewan === idHewan)

  const filtered = hewanList.filter((h) => {
    if (!cocokPaket(h, idPaket)) return false
    if (!search.trim()) return true
    const q = search.toLowerCase()
    if (h.kode_resi.toLowerCase().includes(q)) return true
    const jl = getJamaahFor(h.id)
    if (jl.some((j) => j.nama_lengkap.toLowerCase().includes(q))) return true
    if (jl.some((j) => j.alamat_lengkap?.toLowerCase().includes(q))) return true
    if (jl.some((j) => j.no_hp?.includes(q))) return true
    return false
  })

  const sapiCount = hewanList.filter((h) => h.jenis_hewan === 'SAPI').length
  const kambingCount = hewanList.filter((h) => h.jenis_hewan === 'KAMBING').length
  const namaPeriode = periode.nama_event ?? `Qurban ${periode.tahun}`

  async function handleBukaKembali() {
    setSaving(true)
    try {
      const res = await fetch('/api/periode/buka-kembali', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ periode_id: periode.id }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast.success(`Periode ${periode.tahun} berhasil dibuka kembali`)
      setShowBukaKembali(false)
      router.push(`/w/${slug}/hewan`)
      router.refresh()
    } catch (e) {
      toast.error(pesanError(e, 'Gagal membuka kembali arsip'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="animate-slide-up space-y-3">
      <Link href={`/w/${slug}/arsip`} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary-text">
        <ArrowLeft size={16} aria-hidden /> Kembali ke Arsip
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className={JUDUL}>{namaPeriode}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            <span className={`${LENCANA} border-(--idle-line) bg-(--idle-soft) text-(--idle)`}><Lock size={12} aria-hidden /> Hanya lihat</span>
            {periode.diarsipkan_pada && <>Diarsipkan {new Date(periode.diarsipkan_pada).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })}</>}
          </p>
        </div>
        {userRole === 'SUPER_ADMIN' && !adaPeriodeAktifLain && periode.status === 'arsip' && (
          <button type="button" onClick={() => setShowBukaKembali(true)} className={TOMBOL.peringatan}>Buka Kembali Arsip</button>
        )}
      </div>

      <Strip data={[
        { label: 'Total', nilai: hewanList.length },
        { label: 'Sapi', nilai: sapiCount },
        { label: 'Kambing', nilai: kambingCount },
        { label: 'Jamaah', nilai: jamaahList.length },
      ]} />

      <div className="flex">
        <KotakCari label="Cari kode, nama, alamat, atau no. HP" nilai={search} onUbah={setSearch} />
      </div>
      {/* Arsip hanya menampilkan paket yang benar-benar dipakai periode itu */}
      <PilihPaket paket={paket.map((p) => ({ ...p, aktif: false }))} hewan={hewanList} nilai={idPaket} onPilih={setIdPaket} />

      {filtered.length === 0 && <p className={`${KARTU} px-4 py-10 text-center text-sm text-muted`}>Tidak ada data ditemukan</p>}
      <ul className="space-y-2">
        {filtered.map((h) => {
          const jList = getJamaahFor(h.id)
          const isOpen = expandedId === h.id
          return (
            <li key={h.id} className={KARTU}>
              <button type="button" aria-expanded={isOpen} aria-controls={`arsip-${h.id}`} onClick={() => setExpandedId(isOpen ? null : h.id)}
                className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-2xl px-4 text-left">
                <span className="font-mono text-[15px] font-extrabold text-heading">{h.kode_resi}</span>
                <span className="text-xs text-muted">{labelPaket(paket.find((p) => p.id === h.id_paket) ?? { jenis_hewan: h.jenis_hewan, kode_huruf: '' })} · {jList.length} jamaah</span>
                <ChevronDown size={16} aria-hidden className={`ml-auto text-muted transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && (
                <ol id={`arsip-${h.id}`} className="space-y-2.5 border-t border-line px-4 py-3">
                  {jList.map((j, idx) => (
                    <li key={j.id}>
                      <p className="text-sm font-semibold text-heading">{nomorJamaah(j, idx)}. {j.nama_lengkap}</p>
                      {j.atas_nama && <p className="text-xs text-muted">a.n. {j.atas_nama}</p>}
                      {j.no_hp && <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted"><Phone size={12} aria-hidden /> {j.no_hp}</p>}
                      {j.alamat_lengkap && <p className="mt-0.5 flex items-start gap-1.5 text-xs text-muted"><MapPin size={12} aria-hidden className="mt-0.5 flex-shrink-0" /> {j.alamat_lengkap}</p>}
                    </li>
                  ))}
                  {jList.length === 0 && <li className="text-center text-sm text-muted">Tidak ada jamaah tercatat</li>}
                </ol>
              )}
            </li>
          )
        })}
      </ul>

      {showBukaKembali && (
        <Modal judul="Buka Kembali Arsip?" onClose={() => setShowBukaKembali(false)}
          kaki={<>
            <button type="button" onClick={() => setShowBukaKembali(false)} className={TOMBOL.sekunder}>Batal</button>
            <button type="button" onClick={handleBukaKembali} disabled={saving} className={TOMBOL.peringatan}>{saving ? 'Membuka...' : 'Ya, Buka Kembali'}</button>
          </>}>
          <p className="text-sm">Periode <strong>{namaPeriode}</strong> akan menjadi periode aktif lagi, dan semua datanya bisa diubah.</p>
        </Modal>
      )}
    </div>
  )
}
