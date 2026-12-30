import { jumlahBerkuota } from '@/lib/permintaan'
import type { ItemPermintaan } from '@/types'

/** Chip dari katalog masjid. `maks` membatasi bagian berkuota; null = bebas, 1 = ketukan berikutnya memindahkan pilihan. */
export default function PilihPermintaan({ label, chip, nilai, maks, onUbah }: {
  label: string; chip: ItemPermintaan[]; nilai: string[]; maks: number | null; onUbah: (kode: string[]) => void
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
          return (
            <button key={i.kode} type="button" aria-pressed={dipilih} disabled={!dipilih && i.punya_kuota && penuh}
              onClick={() => ketuk(i)}
              className={`min-h-11 max-w-full cursor-pointer break-words rounded-full border px-3.5 text-sm font-semibold disabled:cursor-not-allowed disabled:border-dashed disabled:bg-surface-2 disabled:text-muted ${dipilih
                ? 'border-(--primary-solid) bg-primary-solid text-white' : 'border-line-strong bg-surface text-body hover:bg-surface-2'}`}>
              {i.label}
            </button>
          )
        })}
      </div>
      {maks !== null && terbatas.length > 0 && (
        <p className="mt-2 text-sm text-muted">{pindah
          ? `Boleh 1 bagian terbatas (${terbatas.map((i) => i.label).join(', ')}). Ketuk yang lain untuk mengganti.`
          : `Dipilih ${terpilih} dari maks. ${maks} bagian terbatas (${terbatas.map((i) => i.label).join(', ')}).`}</p>
      )}
    </div>
  )
}
