import { Check, Hourglass } from 'lucide-react'
import { jumlahBerkuota } from '@/lib/permintaan'
import type { ItemPermintaan } from '@/types'

/** Chip dari katalog masjid. `maks` membatasi bagian berkuota; null = bebas, 1 = ketukan berikutnya memindahkan pilihan.
 *  `antre` hanya dari formulir publik: kode terpilih yang melebihi jatah sapinya. Aturan batasnya sudah tertulis sekali di atas. */
export default function PilihPermintaan({ label, chip, nilai, maks, antre, onUbah }: {
  label: string; chip: ItemPermintaan[]; nilai: string[]; maks: number | null; antre?: string[]; onUbah: (kode: string[]) => void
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
              className={`inline-flex min-h-11 max-w-full items-center gap-1.5 cursor-pointer break-words rounded-full border px-3.5 text-sm font-semibold disabled:cursor-not-allowed disabled:border-dashed disabled:bg-surface-2 disabled:text-muted ${tunggu ? 'border-(--proses-line) bg-(--proses-soft) text-(--proses)' : dipilih
                ? 'border-(--primary-solid) bg-primary-solid text-white' : 'border-line-strong bg-surface text-body hover:bg-surface-2'}`}>
              {tunggu ? <Hourglass size={14} aria-hidden className="flex-shrink-0" /> : dipilih && <Check size={14} aria-hidden className="flex-shrink-0" />}
              {i.label}{tunggu && ' · Antre'}
            </button>
          )
        })}
      </div>
      {maks !== null && terbatas.length > 0 && (!antre || (penuh && terpilih < terbatas.length)) && (
        <p className="mt-2 text-sm text-muted">{pindah
          ? `Boleh 1 bagian terbatas (${terbatas.map((i) => i.label).join(', ')}). Ketuk yang lain untuk mengganti.`
          : `Dipilih ${terpilih} dari maks. ${maks} bagian terbatas${antre ? '' : ` (${terbatas.map((i) => i.label).join(', ')})`}.`}</p>
      )}
    </div>
  )
}
