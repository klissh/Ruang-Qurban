import type { ReactNode } from 'react'
import { Check, Hourglass } from 'lucide-react'
import { jumlahBerkuota } from '@/lib/permintaan'
import type { ItemPermintaan } from '@/types'

/** Kotak 16px di kiri chip dan legenda. Selalu ada dan ukurannya tetap, supaya chip tidak bergeser saat statusnya berubah. */
export function KotakStatus({ status }: { status: 'kosong' | 'dipilih' | 'antre' }) {
  return (
    <span aria-hidden className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${status === 'kosong' ? 'border-slate-300 dark:border-slate-600' : 'border-current'}`}>
      {status === 'dipilih' && <Check size={12} strokeWidth={3} />}
      {status === 'antre' && <Hourglass size={11} strokeWidth={2.5} />}
    </span>
  )
}

/** Chip dari katalog masjid. `maks` membatasi bagian berkuota; null = bebas, 1 = ketukan berikutnya memindahkan pilihan.
 *  `antre` hanya dari formulir publik: kode terpilih yang melebihi jatah sapinya. Aturan batasnya sudah tertulis sekali di atas.
 *  Teks, tebal huruf, dan border chip sama di semua keadaan; `children` tampil tepat di bawah baris chip. */
export default function PilihPermintaan({ label, chip, nilai, maks, antre, onUbah, children }: {
  label: string; chip: ItemPermintaan[]; nilai: string[]; maks: number | null; antre?: string[]; onUbah: (kode: string[]) => void; children?: ReactNode
}) {
  const terbatas = chip.filter((i) => i.punya_kuota)
  const terpilih = jumlahBerkuota(chip, nilai)
  const pindah = maks === 1
  const penuh = maks !== null && !pindah && terpilih >= maks
  const ketuk = (i: ItemPermintaan) => {
    if (nilai.includes(i.kode)) return onUbah(nilai.filter((k) => k !== i.kode))
    onUbah([...(pindah && i.punya_kuota ? nilai.filter((k) => !terbatas.some((x) => x.kode === k)) : nilai), i.kode])
  }
  return (
    <div role="group" aria-label={label}>
      <div className="flex flex-wrap gap-2">
        {chip.map((i) => {
          const dipilih = nilai.includes(i.kode)
          const tunggu = dipilih && antre?.includes(i.kode)
          return (
            <button key={i.kode} type="button" aria-pressed={dipilih} disabled={!dipilih && i.punya_kuota && penuh}
              onClick={() => ketuk(i)}
              className={`inline-flex min-h-11 max-w-full items-center gap-2 cursor-pointer break-words rounded-full border px-3.5 text-sm font-medium disabled:cursor-not-allowed disabled:border-dashed disabled:bg-surface-2 disabled:text-muted ${tunggu ? 'border-(--proses-line) bg-(--proses-soft) text-(--proses)' : dipilih
                ? 'border-(--primary-solid) bg-primary-solid text-white' : 'border-line-strong bg-surface text-body hover:bg-surface-2'}`}>
              <KotakStatus status={tunggu ? 'antre' : dipilih ? 'dipilih' : 'kosong'} />
              {i.label}
            </button>
          )
        })}
      </div>
      {children}
      {maks !== null && terbatas.length > 0 && (!antre || (!pindah && maks < terbatas.length)) && (
        <p className="mt-2 text-sm text-muted">{pindah
          ? `Boleh 1 bagian terbatas (${terbatas.map((i) => i.label).join(', ')}). Ketuk yang lain untuk mengganti.`
          : `Dipilih ${terpilih} dari maks. ${maks} bagian terbatas${antre ? '' : ` (${terbatas.map((i) => i.label).join(', ')})`}.`}</p>
      )}
    </div>
  )
}
