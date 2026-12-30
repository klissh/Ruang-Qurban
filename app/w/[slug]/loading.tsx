import { KARTU } from '@/components/ui/gaya'

/** Kerangka halaman selama data server dimuat, supaya ketukan menu langsung terasa. */
export default function WorkspaceLoading() {
  const balok = 'rounded-lg bg-surface-3'
  return (
    <div role="status" className="space-y-3 motion-safe:animate-pulse">
      <span className="sr-only">Memuat data...</span>
      <div className={`${balok} h-8 w-48`} />
      <div className={`${KARTU} h-14`} />
      <div className={`${KARTU} h-11`} />
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className={`${KARTU} space-y-3 p-4`}>
          <div className={`${balok} h-4 w-1/3`} />
          <div className={`${balok} h-3 w-2/3`} />
        </div>
      ))}
    </div>
  )
}
