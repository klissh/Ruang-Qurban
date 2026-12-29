/** Angka ringkas dalam satu baris. */
export default function Strip({ data }: { data: { label: string; nilai: React.ReactNode; warna?: string }[] }) {
  return (
    <dl className="flex items-stretch justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 sm:justify-start sm:gap-8 sm:px-4">
      {data.map(({ label, nilai, warna }) => (
        <div key={label} className="flex flex-col-reverse">
          <dt className="whitespace-nowrap text-[11px] font-medium text-muted sm:text-xs">{label}</dt>
          <dd className="text-lg font-extrabold leading-tight text-heading" style={{ color: warna }}>{nilai}</dd>
        </div>
      ))}
    </dl>
  )
}
