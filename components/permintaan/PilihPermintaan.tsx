import type { ReactNode } from 'react'
import { Check, Hourglass } from 'lucide-react'
import { jumlahBerkuota } from '@/lib/permintaan'
import type { ItemPermintaan } from '@/types'

/** Aktivitas tidak pernah antre, jadi warnanya dibedakan dari hijau dan kuning bagian hewan. */
export const WARNA_AKTIVITAS = 'border-(--titip-line) bg-(--titip-soft) text-(--titip)'

/** Kotak 16px di kiri chip dan legenda. Selalu ada dan ukurannya tetap, supaya chip tidak bergeser saat statusnya berubah. */
export function KotakStatus({ status }: { status: 'kosong' | 'dipilih' | 'antre' }) {
  return (
    <span aria-hidden className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${status === 'kosong' ? 'border-slate-300 dark:border-slate-600' : 'border-current'}`}>
      {status === 'dipilih' && <Check size={12} strokeWidth={3} />}
      {status === 'antre' && <Hourglass size={11} strokeWidth={2.5} />}
    </span>
  )
}

/** Chip dari katalog masjid, dipisah menurut `punya_kuota`. `maks` membatasi bagian berkuota; null = bebas, 1 = ketukan berikutnya memindahkan pilihan.
 *  `antre` hanya dari formulir publik untuk sapi: kode terpilih yang melebihi jatah sapinya.
 *  Lebar chip mengikuti kolom, dan teks, tebal huruf, serta border sama di semua keadaan; `children` tampil di bawah semua chip.
 *  Jumlah kolom mengikuti lebar wadah (@lg), karena komponen ini juga dipakai di modal panitia yang sempit. */
export default function PilihPermintaan({ label, chip, nilai, maks, antre, onUbah, children }: {
  label: string; chip: ItemPermintaan[]; nilai: string[]; maks: number | null; antre?: string[]; onUbah: (kode: string[]) => void; children?: ReactNode
}) {
  const bagian = chip.filter((i) => i.punya_kuota)
  const aktivitas = chip.filter((i) => !i.punya_kuota)
  const terpilih = jumlahBerkuota(chip, nilai)
  const pindah = maks === 1
  const penuh = maks !== null && !pindah && terpilih >= maks
  const aturan = pindah ? 'Pilih maks. 1' : maks !== null && maks < bagian.length ? `${terpilih}/${maks} dipilih` : antre && 'Ikut kuota sapi'
  const ketuk = (i: ItemPermintaan) => {
    if (nilai.includes(i.kode)) return onUbah(nilai.filter((k) => k !== i.kode))
    onUbah([...(pindah && i.punya_kuota ? nilai.filter((k) => !bagian.some((x) => x.kode === k)) : nilai), i.kode])
  }
  const tombol = (i: ItemPermintaan) => {
    const dipilih = nilai.includes(i.kode)
    const tunggu = dipilih && antre?.includes(i.kode)
    const warna = !dipilih ? 'border-line-strong bg-surface text-body hover:bg-surface-2'
      : tunggu ? 'border-(--proses-line) bg-(--proses-soft) text-(--proses)'
        : i.punya_kuota ? 'border-(--primary-solid) bg-primary-solid text-white' : WARNA_AKTIVITAS
    return (
      <button key={i.kode} type="button" aria-pressed={dipilih} disabled={!dipilih && i.punya_kuota && penuh} onClick={() => ketuk(i)}
        className={`flex min-h-[44px] w-full cursor-pointer items-center justify-start gap-2 rounded-xl border px-3 py-1.5 text-left text-sm font-medium disabled:cursor-not-allowed disabled:border-dashed disabled:bg-surface-2 disabled:text-muted ${warna}`}>
        <KotakStatus status={tunggu ? 'antre' : dipilih ? 'dipilih' : 'kosong'} />
        <span className="min-w-0 break-words">{i.label}</span>
      </button>
    )
  }
  return (
    <div role="group" aria-label={label} className="@container">
      {bagian.length > 0 && (
        <div role="group" aria-label="Bagian Hewan">
          <div className="mb-2 flex items-center justify-between gap-2 text-xs leading-5">
            <p className="font-semibold text-body">Bagian Hewan</p>
            {aturan && <p className="tabular-nums text-muted">{aturan}</p>}
          </div>
          <div className="grid grid-cols-2 gap-2 @lg:grid-cols-4">{bagian.map(tombol)}</div>
        </div>
      )}
      {aktivitas.length > 0 && (
        <div role="group" aria-label="Aktivitas & Pengolahan" className={bagian.length > 0 ? 'mt-3 border-t border-slate-100 pt-3 dark:border-slate-800' : ''}>
          <div className="mb-2 flex items-center justify-between gap-2 text-xs leading-5">
            <p className="font-semibold text-body">Aktivitas &amp; Pengolahan</p>
            <p className="rounded-md border border-(--idle-line) bg-(--idle-soft) px-1.5 text-(--idle)">Tanpa kuota</p>
          </div>
          <div className="grid grid-cols-1 gap-2 @lg:grid-cols-2">{aktivitas.map(tombol)}</div>
        </div>
      )}
      {children}
    </div>
  )
}
