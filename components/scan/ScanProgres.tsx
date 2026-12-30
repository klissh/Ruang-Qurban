'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import QrScannerModal from './QrScannerModal'
import RingkasJamaah from './RingkasJamaah'
import { TOMBOL } from '@/components/ui/gaya'
import { tandaiKantong } from '@/lib/cariQr'
import { pesanError } from '@/lib/errors'
import { STATUS_CONFIG } from '@/lib/statusLabels'
import type { HasilQr, HewanStation } from '@/types'

/** Scan di halaman Progres: QR hewan membuka station-nya, QR jamaah menandai kantongnya. */
export default function ScanProgres({ onHewan, onBerubah, onClose }: {
  onHewan: (hewan: HewanStation) => void; onBerubah: () => void; onClose: () => void
}) {
  const [jamaah, setJamaah] = useState<Extract<HasilQr, { tipe: 'jamaah' }>['data'] | null>(null)
  const [menyimpan, setMenyimpan] = useState(false)

  async function tandai() {
    if (!jamaah) return
    setMenyimpan(true)
    try {
      const { sebelumnya } = await tandaiKantong(jamaah.id, true)
      toast.success(`${jamaah.nama_lengkap}: ${sebelumnya ? 'kantong sudah ditandai sebelumnya' : 'kantong terlabel'}`)
      setJamaah(null)
      onBerubah()
    } catch (e) {
      toast.error(pesanError(e, 'Gagal menandai kantong'))
    } finally {
      setMenyimpan(false)
    }
  }

  const hewan = jamaah?.hewan
  const bisa = hewan?.status === 'PACKING' && !jamaah?.sudah_dipacking
  return (
    <QrScannerModal judul="Scan QR" onClose={onClose} onHasil={(h) => { if (h.tipe === 'hewan') onHewan(h.data); else setJamaah(h.data) }}>
      {jamaah && (
        <RingkasJamaah jamaah={jamaah}>
          {!bisa && (
            <p role="status" className="rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm font-semibold text-body">
              {jamaah.sudah_dipacking ? `Kantong sudah ditandai${jamaah.dipacking_oleh ? ` oleh ${jamaah.dipacking_oleh}` : ''}.`
                : hewan ? `${hewan.kode_resi} ada di tahap ${STATUS_CONFIG[hewan.status].labelShort}. Kantong ditandai saat tahap Packing.`
                : 'Jamaah ini belum punya hewan.'}
            </p>
          )}
          {bisa && <button type="button" onClick={tandai} disabled={menyimpan} className={`${TOMBOL.utama} min-h-14 w-full text-base`}>{menyimpan ? 'Menyimpan...' : 'Tandai Kantong Terlabel'}</button>}
          <button type="button" onClick={() => setJamaah(null)} className={`${TOMBOL.sekunder} w-full`}>Scan Berikutnya</button>
        </RingkasJamaah>
      )}
    </QrScannerModal>
  )
}
