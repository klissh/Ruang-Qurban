import { jumlahBerkuota } from '@/lib/permintaan'
import type { ItemPermintaan } from '@/types'

/** Chip dari katalog masjid. `maks` membatasi bagian berkuota; null = bebas. */
export default function PilihPermintaan({ label, chip, nilai, maks, onUbah }: {
  label: string; chip: ItemPermintaan[]; nilai: string[]; maks: number | null; onUbah: (kode: string[]) => void
}) {
  const terbatas = chip.filter((i) => i.punya_kuota)
  const penuh = maks !== null && jumlahBerkuota(chip, nilai) >= maks
  return (
    <div role="group" aria-label={label}>
      <div className="flex flex-wrap gap-1.5">
        {chip.map((i) => {
          const dipilih = nilai.includes(i.kode)
          return (
            <button key={i.kode} type="button" aria-pressed={dipilih} disabled={!dipilih && i.punya_kuota && penuh}
              onClick={() => onUbah(dipilih ? nilai.filter((k) => k !== i.kode) : [...nilai, i.kode])}
              className={`min-h-11 max-w-full cursor-pointer break-words rounded-full border px-3.5 text-sm font-semibold disabled:cursor-not-allowed disabled:border-dashed disabled:bg-surface-2 disabled:text-muted ${dipilih
                ? 'border-(--primary-solid) bg-primary-solid text-white' : 'border-line-strong bg-surface text-body hover:bg-surface-2'}`}>
              {i.label}
            </button>
          )
        })}
      </div>
      {maks !== null && terbatas.length > 0 && (
        <p className="mt-1 text-xs text-muted">Pilih maks. {maks} bagian terbatas ({terbatas.map((i) => i.label).join(', ')}).</p>
      )}
    </div>
  )
}
