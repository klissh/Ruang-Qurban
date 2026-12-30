'use client'

import { useState } from 'react'
import { FileDown } from 'lucide-react'
import { toast } from 'sonner'
import type { Bayar, StatusBayar } from '@/types'
import { pesanError } from '@/lib/errors'
import { rupiah } from '@/lib/pendaftaran'
import { BAYAR_CONFIG } from '@/lib/statusLabels'
import { IsianRupiah, PilihSatu } from '@/components/ui/kontrol'
import { KARTU, LENCANA, TOMBOL } from '@/components/ui/gaya'

type IsiBayar = Pick<Bayar, 'nominal_tagihan' | 'nominal_terbayar' | 'status_bayar'>

export function LencanaBayar({ bayar }: { bayar: IsiBayar }) {
  const n = BAYAR_CONFIG[bayar.status_bayar]
  return (
    <span className={LENCANA} style={{ background: n.bg, color: n.color, borderColor: n.border }}>
      <span className="sr-only">Pembayaran: </span>{n.label}{bayar.nominal_terbayar > 0 && ` · ${rupiah(bayar.nominal_terbayar)}`}
    </span>
  )
}

/** Uang masuk dan jumlah jamaah per status bayar, dengan unduhan rekap untuk laporan DKM. */
export function RingkasBayar({ jamaah, bisaEkspor }: { jamaah: IsiBayar[]; bisaEkspor: boolean }) {
  const [mengunduh, setMengunduh] = useState(false)
  const jumlah = (s: StatusBayar) => jamaah.filter((j) => j.status_bayar === s).length
  const total = (k: 'nominal_tagihan' | 'nominal_terbayar') => jamaah.reduce((n, j) => n + j[k], 0)
  const tagihan = total('nominal_tagihan')

  async function ekspor() {
    setMengunduh(true)
    try {
      const res = await fetch('/api/rekap')
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error)
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a')
      a.href = url
      a.download = res.headers.get('content-disposition')?.match(/filename="(.+)"/)?.[1] ?? 'rekap-qurban.xlsx'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (e) {
      toast.error(pesanError(e, 'Rekap gagal dibuat'))
    } finally {
      setMengunduh(false)
    }
  }

  return (
    <section aria-label="Pembayaran" className={`${KARTU} flex flex-wrap items-center gap-x-4 gap-y-2 py-2 pl-3 pr-2 sm:pl-4`}>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-body">
          Terbayar <strong className="whitespace-nowrap text-heading">{rupiah(total('nominal_terbayar'))}</strong>{tagihan > 0 && <> dari <span className="whitespace-nowrap">{rupiah(tagihan)}</span></>}
        </p>
        <p className="text-xs text-muted">{jumlah('LUNAS')} lunas · {jumlah('DP')} DP · {jumlah('BELUM_BAYAR')} belum</p>
      </div>
      {bisaEkspor && (
        <button type="button" onClick={ekspor} disabled={mengunduh} className={`${TOMBOL.sekunder} px-3`}>
          <FileDown size={16} aria-hidden />{mengunduh ? 'Menyiapkan...' : <span><span className="max-sm:sr-only">Ekspor </span>Rekap Excel</span>}
        </button>
      )}
    </section>
  )
}

export function FormBayar({ nilai, onUbah, diverifikasiOleh }: {
  nilai: IsiBayar; onUbah: (n: IsiBayar) => void; diverifikasiOleh: string | null
}) {
  return (
    <fieldset className="mt-4 space-y-3 rounded-xl border border-line px-3.5 pb-3.5">
      <legend className="px-1.5 text-sm font-bold text-heading">Pembayaran</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <IsianRupiah label="Tagihan (Rp)" nilai={nilai.nominal_tagihan || null} placeholder="0" onUbah={(n) => onUbah({ ...nilai, nominal_tagihan: n ?? 0 })} />
        <IsianRupiah label="Terbayar (Rp)" nilai={nilai.nominal_terbayar || null} placeholder="0" onUbah={(n) => onUbah({ ...nilai, nominal_terbayar: n ?? 0 })} />
      </div>
      <PilihSatu label="Status Bayar" nilai={nilai.status_bayar} onPilih={(s) => onUbah({ ...nilai, status_bayar: s })}
        pilihan={(['BELUM_BAYAR', 'DP', 'LUNAS'] as const).map((key) => ({ key, label: BAYAR_CONFIG[key].label }))} />
      {diverifikasiOleh && <p className="text-xs text-muted">Terakhir diverifikasi oleh {diverifikasiOleh}</p>}
    </fieldset>
  )
}
