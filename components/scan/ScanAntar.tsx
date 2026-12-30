'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import QrScannerModal from './QrScannerModal'
import RingkasJamaah from './RingkasJamaah'
import { CustomSelect } from '@/components/ui/CustomSelect'
import { LABEL, TOMBOL } from '@/components/ui/gaya'
import { useWorkspace } from '@/context/WorkspaceContext'
import { pesanError } from '@/lib/errors'
import { STATUS_ANTAR_CONFIG, STATUS_CONFIG } from '@/lib/statusLabels'
import type { Hewan, HewanStation, JamaahQr, Kurir, StatusAntar } from '@/types'

type HewanRef = Pick<Hewan, 'kode_resi' | 'status'>
export interface HasilAntar { id: string; status_antar: StatusAntar; waktu_antar: string | null; diantar_oleh: string | null; keterangan_gagal: string | null }

/** Kurir Scan Cepat: pindai label, satu ketukan, lanjut ke label berikutnya. */
export default function ScanAntar({ kurirList, onBerubah, onClose }: {
  kurirList: Kurir[]; onBerubah: (baru: HasilAntar) => void; onClose: () => void
}) {
  const { namaUser } = useWorkspace()
  // Bertahan selama jendela scan terbuka, jadi kurir cukup dipilih sekali
  const [kurir, setKurir] = useState('')
  const [pilihan, setPilihan] = useState<HewanStation | null>(null)
  const [dipilih, setDipilih] = useState<{ jamaah: JamaahQr; hewan: HewanRef | null } | null>(null)
  const [konflik, setKonflik] = useState('')
  const [menyimpan, setMenyimpan] = useState(false)

  function berikutnya() {
    setPilihan(null); setDipilih(null); setKonflik('')
  }

  async function simpan(status_antar: StatusAntar) {
    if (!dipilih) return
    const { jamaah } = dipilih
    // Kurir yang sudah tercatat tidak diganti saat daging diterima
    const catatKurir = jamaah.metode_ambil === 'DIANTAR' && (status_antar === 'SEDANG_DIANTAR' || !jamaah.diantar_oleh)
    setMenyimpan(true)
    try {
      const res = await fetch('/api/pengantaran', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids: [jamaah.id], status_antar, expected_status: jamaah.status_antar, expected_kurir: jamaah.diantar_oleh,
          diantar_oleh: catatKurir ? kurir || namaUser : undefined,
        }),
      })
      const hasil = await res.json()
      if (res.status === 409) { setKonflik(hasil.error); return }
      if (!res.ok) throw new Error(hasil.error)
      onBerubah(hasil.updated[0])
      toast.success(`${jamaah.nama_lengkap}: ${STATUS_ANTAR_CONFIG[status_antar].label}`)
      berikutnya()
    } catch (e) {
      toast.error(pesanError(e, 'Gagal memperbarui status'))
    } finally {
      setMenyimpan(false)
    }
  }

  const j = dipilih?.jamaah
  const h = dipilih?.hewan
  const siap = h?.status === 'SELESAI' && j?.status_antar !== 'SUDAH_DIANTAR' && !konflik
  const cfg = j && STATUS_ANTAR_CONFIG[j.status_antar]
  return (
    <QrScannerModal judul="Kurir Scan Cepat" onClose={onClose}
      onHasil={(hasil) => {
        if (hasil.tipe === 'jamaah') setDipilih({ jamaah: hasil.data, hewan: hasil.data.hewan })
        else if (hasil.data.jamaah.length === 1) setDipilih({ jamaah: hasil.data.jamaah[0], hewan: hasil.data })
        else setPilihan(hasil.data)
      }}>
      {j && cfg ? (
        <RingkasJamaah jamaah={j}>
          <p role="status" className="rounded-xl border px-3.5 py-2.5 text-sm font-semibold"
            style={konflik ? undefined : { background: cfg.bg, borderColor: cfg.border, color: cfg.color }}>
            {konflik || (h?.status !== 'SELESAI'
              ? (h ? `${h.kode_resi} belum Siap Distribusi (sekarang ${STATUS_CONFIG[h.status].labelShort}).` : 'Jamaah ini belum punya hewan.')
              : `${cfg.label}${j.diantar_oleh ? `, ${j.diantar_oleh}` : ''}`)}
          </p>
          {siap && (
            <>
              {j.metode_ambil === 'DIANTAR' && (
                <div>
                  <label htmlFor="scan-kurir" className={LABEL}>Kurir</label>
                  <CustomSelect id="scan-kurir" label="Kurir" value={kurir} onChange={setKurir}
                    options={[{ value: '', label: `Saya (${namaUser})` }, ...kurirList.map((k) => ({ value: k.nama, label: k.nama }))]} />
                </div>
              )}
              <div className="flex flex-col gap-2">
                {j.metode_ambil === 'DIANTAR' && j.status_antar !== 'SEDANG_DIANTAR' && (
                  <button type="button" disabled={menyimpan} onClick={() => simpan('SEDANG_DIANTAR')} className={`${TOMBOL.utama} min-h-14 w-full text-base`}>Sedang Diantar</button>
                )}
                <button type="button" disabled={menyimpan} onClick={() => simpan('SUDAH_DIANTAR')}
                  className={`${j.metode_ambil !== 'DIANTAR' || j.status_antar === 'SEDANG_DIANTAR' ? TOMBOL.utama : TOMBOL.sekunder} min-h-14 w-full text-base`}>Sudah Diterima</button>
              </div>
            </>
          )}
          <button type="button" onClick={berikutnya} className={`${siap ? TOMBOL.sekunder : TOMBOL.utama} w-full`}>Scan Berikutnya</button>
        </RingkasJamaah>
      ) : pilihan && (
        <div>
          <p className="mb-2 text-sm text-body"><strong className="font-mono text-heading">{pilihan.kode_resi}</strong>: {pilihan.jamaah.length ? 'pilih jamaahnya' : 'belum ada jamaah'}</p>
          <ul className="space-y-2">
            {pilihan.jamaah.map((x) => (
              <li key={x.id}>
                <button type="button" onClick={() => setDipilih({ jamaah: x, hewan: pilihan })} className={`${TOMBOL.sekunder} w-full justify-between gap-3 text-left`}>
                  <span className="min-w-0 flex-1 truncate">{x.nama_lengkap}</span>
                  <span className="flex-shrink-0 text-xs font-normal text-muted">{STATUS_ANTAR_CONFIG[x.status_antar].label}</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={berikutnya} className={`${TOMBOL.sekunder} mt-3 w-full`}>Scan Berikutnya</button>
        </div>
      )}
    </QrScannerModal>
  )
}
