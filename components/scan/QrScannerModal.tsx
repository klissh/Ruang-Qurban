'use client'

import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import { Isian } from '@/components/ui/kontrol'
import { TOMBOL } from '@/components/ui/gaya'
import { cariQr } from '@/lib/cariQr'
import { pesanError } from '@/lib/errors'
import type { HasilQr } from '@/types'

type Pembaca = (video: HTMLVideoElement) => Promise<string | null>
interface Detektor { detect: (sumber: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
interface KelasDetektor { new (opsi: { formats: string[] }): Detektor; getSupportedFormats: () => Promise<string[]> }

const JEDA_BACA = 150
const JEDA_KODE_SAMA = 2500
const SISI_MAKS = 720

/** Pembaca QR bawaan browser (Chrome Android) bila ada; selain itu jsQR, yang baru diunduh saat dibutuhkan. */
async function buatPembaca(): Promise<Pembaca> {
  const Kelas = (window as unknown as { BarcodeDetector?: KelasDetektor }).BarcodeDetector
  if (Kelas && (await Kelas.getSupportedFormats().catch(() => [] as string[])).includes('qr_code')) {
    const detektor = new Kelas({ formats: ['qr_code'] })
    return async (video) => (await detektor.detect(video))[0]?.rawValue ?? null
  }
  const { default: jsQR } = await import('jsqr')
  const kanvas = document.createElement('canvas')
  const ctx = kanvas.getContext('2d', { willReadFrequently: true })!
  return async (video) => {
    const skala = Math.min(1, SISI_MAKS / Math.max(video.videoWidth, video.videoHeight))
    kanvas.width = Math.round(video.videoWidth * skala)
    kanvas.height = Math.round(video.videoHeight * skala)
    ctx.drawImage(video, 0, 0, kanvas.width, kanvas.height)
    return jsQR(ctx.getImageData(0, 0, kanvas.width, kanvas.height).data, kanvas.width, kanvas.height, { inversionAttempts: 'dontInvert' })?.data ?? null
  }
}

function pesanKamera(e: unknown): string {
  const nama = e instanceof DOMException ? e.name : ''
  if (nama === 'NotAllowedError') return 'Izin kamera ditolak. Izinkan kamera untuk situs ini di pengaturan browser, atau ketik kodenya di bawah.'
  if (nama === 'NotFoundError' || nama === 'OverconstrainedError') return 'Kamera tidak ditemukan. Ketik kodenya di bawah.'
  if (nama === 'NotReadableError') return 'Kamera sedang dipakai aplikasi lain. Tutup aplikasi itu, atau ketik kodenya di bawah.'
  return 'Kamera tidak bisa dibuka di browser ini. Ketik kodenya di bawah.'
}

/** Selama children terisi (hasil pindai sedang ditampilkan), kamera tetap menyala tetapi tidak membaca. */
export default function QrScannerModal({ judul, onHasil, onClose, children }: {
  judul: string; onHasil: (hasil: HasilQr) => void; onClose: () => void; children?: React.ReactNode
}) {
  const video = useRef<HTMLVideoElement>(null)
  const terakhir = useRef({ kode: '', waktu: 0 })
  const [masalahKamera, setMasalahKamera] = useState('')
  const [masalah, setMasalah] = useState('')
  const [mencari, setMencari] = useState(false)
  const [ketikan, setKetikan] = useState('')
  const berhenti = !!children || mencari

  async function cari(kode: string) {
    setMasalah('')
    if (!/^[\w-]{1,64}$/.test(kode)) { setMasalah('Kode ini bukan dari label atau tag Ruang Qurban.'); return }
    setMencari(true)
    try {
      onHasil(await cariQr(kode))
      setKetikan('')
    } catch (e) {
      setMasalah(pesanError(e, 'Gagal mencari kode'))
    } finally {
      setMencari(false)
    }
  }

  const terbaca = useEffectEvent((kode: string) => {
    // QR yang masih di depan kamera tidak dibaca berulang-ulang
    const sama = kode === terakhir.current.kode && Date.now() - terakhir.current.waktu < JEDA_KODE_SAMA
    terakhir.current = { kode, waktu: Date.now() }
    if (sama || berhenti) return
    navigator.vibrate?.(60)
    void cari(kode)
  })

  useEffect(() => {
    let aktif = true
    let stream: MediaStream | undefined
    let timer: ReturnType<typeof setTimeout>

    async function mulai() {
      const v = video.current!
      try {
        // Tanpa https, mediaDevices tidak ada dan baris ini melempar galat biasa
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        })
        if (!aktif) { stream.getTracks().forEach((t) => t.stop()); return }
        v.srcObject = stream
        await v.play()
        const baca = await buatPembaca()
        const ulang = async () => {
          if (!aktif) return
          const kode = v.readyState >= v.HAVE_CURRENT_DATA ? await baca(v).catch(() => null) : null
          if (!aktif) return
          if (kode) terbaca(kode.trim())
          timer = setTimeout(ulang, JEDA_BACA)
        }
        void ulang()
      } catch (e) {
        if (aktif) setMasalahKamera(pesanKamera(e))
      }
    }
    void mulai()
    return () => {
      aktif = false
      clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  return (
    <Modal judul={judul} onClose={onClose}>
      {masalahKamera ? (
        <p role="alert" className="rounded-xl border border-(--proses-line) bg-(--proses-soft) px-3.5 py-3 text-sm font-semibold text-(--proses)">{masalahKamera}</p>
      ) : (
        <div className={`relative overflow-hidden rounded-xl bg-black ${children ? 'h-20' : 'h-[42dvh]'}`}>
          <video ref={video} muted playsInline aria-label="Tampilan kamera" className="h-full w-full object-cover" />
          {!children && <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 aspect-square h-3/5 max-w-[80%] -translate-x-1/2 -translate-y-1/2 rounded-2xl border-4 border-white/90" />}
        </div>
      )}
      <p aria-live="polite" className="mt-2 min-h-5 text-center text-sm text-muted">
        {mencari ? 'Mencari data...' : children || masalahKamera ? '' : 'Arahkan kamera ke QR di tag atau label.'}
      </p>
      {masalah && !children && <p role="alert" className="mt-1 rounded-xl border border-(--gagal-line) bg-gagal-soft px-3.5 py-2.5 text-sm font-semibold text-gagal">{masalah}</p>}
      {children ?? (
        <form className="mt-3 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void cari(ketikan.trim()) }}>
          <div className="min-w-0 flex-1">
            <Isian label="Atau ketik kode" value={ketikan} placeholder="SAPI-A01-3" autoComplete="off" autoCapitalize="characters" maxLength={64}
              onChange={(e) => setKetikan(e.target.value)} />
          </div>
          <button type="submit" disabled={mencari || !ketikan.trim()} className={TOMBOL.utama}><Search size={16} aria-hidden /> Cari</button>
        </form>
      )}
    </Modal>
  )
}
