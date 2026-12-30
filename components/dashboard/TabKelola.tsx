'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'

export type TabKunci = 'anggota' | 'role' | 'kurir' | 'pendaftaran' | 'info'

/** Tab yang menyambungkan halaman Anggota dan Pengaturan. Hanya Super Admin yang bisa membuka semuanya. `onCegat` menerima tujuan klik sebagai ganti berpindah. */
export default function TabKelola({ aktif, slug, onCegat }: { aktif: TabKunci; slug: string; onCegat?: (href: string) => void }) {
  const tab: { key: TabKunci; label: string; href: string }[] = [
    { key: 'anggota', label: 'Anggota', href: `/w/${slug}/panitia` },
    { key: 'role', label: 'Role', href: `/w/${slug}/pengaturan?tab=role` },
    { key: 'kurir', label: 'Kurir', href: `/w/${slug}/pengaturan?tab=kurir` },
    { key: 'pendaftaran', label: 'Pendaftaran', href: `/w/${slug}/pengaturan?tab=pendaftaran` },
    { key: 'info', label: 'Info Masjid', href: `/w/${slug}/pengaturan?tab=info` },
  ]
  // Di HP kelima tab tidak muat sekaligus; geser barisnya supaya tab yang aktif selalu terlihat
  const baris = useRef<HTMLElement>(null)
  useEffect(() => {
    const nav = baris.current
    const el = nav?.querySelector<HTMLElement>('[aria-current]')
    if (nav && el) nav.scrollLeft = el.offsetLeft - (nav.clientWidth - el.offsetWidth) / 2
  }, [aktif])

  return (
    <nav ref={baris} aria-label="Kelola masjid" className="relative flex overflow-x-auto rounded-xl border border-line-strong bg-surface p-0.5 [scrollbar-width:none] sm:max-w-xl">
      {tab.map(({ key, label, href }) => (
        <Link key={key} href={href} aria-current={aktif === key ? 'page' : undefined}
          onClick={(e) => {
            if (!onCegat || aktif === key || e.ctrlKey || e.metaKey || e.shiftKey) return // tab browser baru tidak membuang isian
            e.preventDefault()
            e.nativeEvent.stopImmediatePropagation() // NavigationProgress juga mendengar klik ini
            onCegat(href)
          }}
          className={`flex min-h-11 flex-auto items-center justify-center whitespace-nowrap rounded-[10px] px-2.5 text-sm font-semibold ${aktif === key ? 'bg-primary-soft text-primary-text' : 'text-body hover:bg-surface-2'}`}>
          {label}
        </Link>
      ))}
    </nav>
  )
}
