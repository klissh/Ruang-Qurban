import { LENCANA } from '@/components/ui/gaya'
import { PERMINTAAN_NADA } from '@/lib/statusLabels'
import type { PermintaanTampil } from '@/types'

/** Emerald = dari hewan sendiri, amber = masih cadangan, biru = dari sisa sapi lain. */
export default function LencanaPermintaan({ daftar }: { daftar: PermintaanTampil[] | undefined }) {
  if (!daftar?.length) return null
  return (
    <ul aria-label="Permintaan khusus" className="mt-1 flex flex-wrap gap-1.5">
      {daftar.map((p) => {
        const n = PERMINTAAN_NADA[p.status]
        return (
          <li key={p.id} className={`${LENCANA} max-w-full whitespace-normal!`} style={{ background: n.bg, color: n.color, borderColor: n.border }}>
            <span className="min-w-0 break-words">{p.label_item}{p.status === 'CADANGAN' ? ` · Cadangan${p.nomor ? ` #${p.nomor}` : ''}` : p.sumber && ` · dari ${p.sumber}`}</span>
          </li>
        )
      })}
    </ul>
  )
}
