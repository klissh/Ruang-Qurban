import Link from 'next/link'

export type TabKunci = 'anggota' | 'role' | 'kurir' | 'info'

/** Tab yang menyambungkan halaman Anggota dan Pengaturan. Hanya Super Admin yang bisa membuka semuanya. */
export default function TabKelola({ aktif, slug }: { aktif: TabKunci; slug: string }) {
  const tab: { key: TabKunci; label: string; href: string }[] = [
    { key: 'anggota', label: 'Anggota', href: `/w/${slug}/panitia` },
    { key: 'role', label: 'Role', href: `/w/${slug}/pengaturan?tab=role` },
    { key: 'kurir', label: 'Kurir', href: `/w/${slug}/pengaturan?tab=kurir` },
    { key: 'info', label: 'Info Masjid', href: `/w/${slug}/pengaturan?tab=info` },
  ]
  return (
    <nav aria-label="Kelola masjid" className="flex rounded-xl border border-line-strong bg-surface p-0.5 sm:max-w-lg">
      {tab.map(({ key, label, href }) => (
        <Link key={key} href={href} aria-current={aktif === key ? 'page' : undefined}
          className={`flex min-h-11 flex-auto items-center justify-center whitespace-nowrap px-2 rounded-[10px] text-sm font-semibold ${aktif === key ? 'bg-primary-soft text-primary-text' : 'text-body hover:bg-surface-2'}`}>
          {label}
        </Link>
      ))}
    </nav>
  )
}
