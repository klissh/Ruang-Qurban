import { METODE_AMBIL } from '@/lib/statusLabels'
import type { MetodeAmbil } from '@/types'

export function LencanaMetode({ metode }: { metode: MetodeAmbil }) {
  return (
    <span className="flex-shrink-0 whitespace-nowrap rounded-md border border-line-strong bg-surface-2 px-2 py-0.5 text-xs font-extrabold uppercase text-heading">
      {METODE_AMBIL[metode].cetak}
    </span>
  )
}
