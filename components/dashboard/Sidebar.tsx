'use client'

import { useRef } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Eye, LogOut, Menu, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useWorkspace } from '@/context/WorkspaceContext'
import ThemeToggle from '@/components/ui/ThemeToggle'
import { menuUntuk, type MenuItem } from './menu'

export async function keluar(tujuan: '/' | '/login') {
  await createClient().auth.signOut()
  // Sengaja muat ulang penuh supaya tidak ada data masjid yang tersisa di memori
  window.location.href = tujuan
}

function Logo({ className }: { className: string }) {
  // Logo memakai latar putih di kedua tema karena gambarnya berwarna gelap
  return (
    <span className={`flex flex-shrink-0 items-center justify-center rounded-xl border border-line bg-white p-1 ${className}`}>
      <Image src="/logo.png" alt="" width={40} height={40} className="h-full w-full object-contain" />
    </span>
  )
}

function TombolKeluar() {
  const { isDemo } = useWorkspace()
  return (
    <button type="button" onClick={() => keluar(isDemo ? '/' : '/login')}
      className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-medium text-gagal hover:bg-gagal-soft">
      <LogOut size={18} aria-hidden />
      {isDemo ? 'Keluar Demo' : 'Keluar'}
    </button>
  )
}

/** Navigasi dashboard: sidebar di layar lebar, header dan tab bawah di HP. */
export default function Sidebar({ periodeAktif, lencanaPendaftaran }: { periodeAktif: string | null; lencanaPendaftaran: React.ReactNode }) {
  const { role, roleName, namaUser, namaWorkspace, slug, permissions, isDemo } = useWorkspace()
  const pathname = usePathname()
  const laci = useRef<HTMLDialogElement>(null)

  const grup = menuUntuk(role, permissions, isDemo)
  const tab = grup.flatMap((g) => g.items).filter((i) => i.labelPendek)
  const grupLaci = grup
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.labelPendek) }))
    .filter((g) => g.items.length > 0)

  const aktif = (key: string) => pathname.split('/')[3] === key
  const diLaci = grupLaci.some((g) => g.items.some((i) => aktif(i.key)))
  const tutupLaci = () => laci.current?.close()

  const tautan = ({ key, label, icon: Icon, izin }: MenuItem) => (
    <Link
      key={key}
      href={`/w/${slug}/${key}`}
      onClick={tutupLaci}
      aria-current={aktif(key) ? 'page' : undefined}
      className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm ${aktif(key)
        ? 'bg-primary-soft font-semibold text-primary-text'
        : 'font-medium text-body hover:bg-surface-2'}`}
    >
      <Icon size={18} aria-hidden />
      <span className="flex-1">{label}</span>
      {key === 'pendaftaran' && lencanaPendaftaran}
      {izin !== 'super_admin' && permissions[izin] === 'visitor' && (
        <span title="Mode lihat saja" className="text-muted"><Eye size={14} aria-label="Mode lihat saja" /></span>
      )}
    </Link>
  )

  const daftarMenu = (kelompok: typeof grup) => kelompok.map((g) => (
    <div key={g.judul} className="mb-4">
      <p className="mb-1 px-3 text-[11px] font-bold uppercase tracking-wider text-muted">{g.judul}</p>
      {g.items.map(tautan)}
    </div>
  ))

  const tabKelas = (nyala: boolean) =>
    `flex min-h-11 min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px] ${nyala
      ? 'font-bold text-primary-text' : 'font-medium text-muted'}`
  const tabIkon = (nyala: boolean) => `flex h-7 w-12 items-center justify-center rounded-full ${nyala ? 'bg-primary-soft' : ''}`

  return (
    <>
      {/* Layar lebar */}
      <aside className="sticky top-0 hidden h-dvh w-64 flex-shrink-0 flex-col border-r border-line bg-surface lg:flex">
        <div className="flex items-center gap-3 px-4 pb-4 pt-5">
          <Logo className="h-10 w-10" />
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-heading">{namaWorkspace || 'Ruang Qurban'}</p>
            <p className="truncate text-xs text-muted">{namaUser}</p>
            <p className="truncate text-xs font-semibold text-primary-text">{roleName}</p>
          </div>
        </div>
        <nav aria-label="Menu utama" className="min-h-0 flex-1 overflow-y-auto px-3 pt-2">{daftarMenu(grup)}</nav>
        <div className="border-t border-line px-3 pb-16 pt-2">
          <ThemeToggle denganLabel />
          <TombolKeluar />
        </div>
      </aside>

      {/* HP dan tablet */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2.5 border-b border-line bg-surface pl-4 pr-1.5 lg:hidden">
        <Logo className="h-8 w-8" />
        <p className="min-w-0 truncate text-sm font-extrabold text-heading">{namaWorkspace || 'Ruang Qurban'}</p>
        {periodeAktif && (
          <span className="flex-shrink-0 rounded-full border border-primary-line bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary-text">
            <span className="sr-only">Periode aktif </span>{periodeAktif}
          </span>
        )}
        <div className="ml-auto flex-shrink-0"><ThemeToggle /></div>
      </header>

      <nav aria-label="Navigasi bawah"
        className="fixed inset-x-0 bottom-0 z-40 box-content flex h-16 items-stretch border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
        {tab.map(({ key, labelPendek, icon: Icon }) => (
          <Link key={key} href={`/w/${slug}/${key}`} aria-current={aktif(key) ? 'page' : undefined} className={tabKelas(aktif(key))}>
            <span className={tabIkon(aktif(key))}><Icon size={20} aria-hidden /></span>
            {labelPendek}
          </Link>
        ))}
        <button type="button" aria-haspopup="dialog" onClick={() => laci.current?.showModal()} className={tabKelas(diLaci)}>
          <span className={`${tabIkon(diLaci)} relative`}>
            <Menu size={20} aria-hidden />
            <span className="absolute -right-1 -top-1">{lencanaPendaftaran}</span>
          </span>
          Menu
        </button>
      </nav>

      {/* <dialog> bawaan: Escape, fokus terkunci, dan fokus kembali ke tombol sudah ditangani browser */}
      <dialog
        ref={laci}
        aria-label="Menu lainnya"
        onClick={(e) => { if (e.target === e.currentTarget) tutupLaci() }}
        className="mx-0 mb-0 mt-auto max-h-[85dvh] w-full max-w-none rounded-t-2xl border-t border-line bg-surface text-body backdrop:bg-(--overlay) animate-slide-up"
      >
        <div className="px-3 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2">
          <div className="mb-2 flex items-center gap-2 pl-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-heading">{namaUser}</p>
              <p className="truncate text-xs text-muted">{roleName}</p>
            </div>
            <button type="button" aria-label="Tutup menu" onClick={tutupLaci}
              className="flex h-11 w-11 flex-shrink-0 cursor-pointer items-center justify-center rounded-xl text-body hover:bg-surface-2">
              <X size={20} aria-hidden />
            </button>
          </div>
          {daftarMenu(grupLaci)}
          <div className="border-t border-line pt-2">
            <ThemeToggle denganLabel />
            <TombolKeluar />
          </div>
        </div>
      </dialog>
    </>
  )
}
