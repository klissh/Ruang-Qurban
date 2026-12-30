import {
  LayoutDashboard, Beef, Activity, ScrollText, Users, Truck, Archive, Settings, Inbox, type LucideIcon,
} from 'lucide-react'
import type { Role } from '@/types'
import type { PermissionKey, WorkspacePermissions } from '@/lib/permissions'

export interface MenuItem {
  key: string
  label: string
  labelPendek?: string // ada = tampil sebagai tab di navigasi bawah HP
  icon: LucideIcon
  izin: PermissionKey | 'super_admin'
  penuh?: boolean // mode lihat saja tidak cukup, kecuali di demo
}

const MENU: { judul: string; items: MenuItem[] }[] = [
  { judul: 'Operasional', items: [
    { key: 'analitik',    label: 'Ringkasan',         labelPendek: 'Ringkasan', icon: LayoutDashboard, izin: 'analitik' },
    { key: 'hewan',       label: 'Data Hewan',        labelPendek: 'Hewan',     icon: Beef,            izin: 'data_hewan' },
    { key: 'pendaftaran', label: 'Pendaftaran',       icon: Inbox,           izin: 'data_hewan', penuh: true },
    { key: 'status',      label: 'Progres Sembelih',  labelPendek: 'Progres',   icon: Activity,        izin: 'status' },
    { key: 'pengantaran', label: 'Pengantaran',       labelPendek: 'Antar',     icon: Truck,           izin: 'pengantaran' },
  ] },
  { judul: 'Riwayat', items: [
    { key: 'log',         label: 'Log Aktivitas',     icon: ScrollText,      izin: 'log' },
    { key: 'arsip',       label: 'Arsip Periode',     icon: Archive,         izin: 'arsip' },
  ] },
  { judul: 'Kelola', items: [
    { key: 'panitia',     label: 'Manajemen Anggota', icon: Users,           izin: 'manajemen_anggota' },
    { key: 'pengaturan',  label: 'Pengaturan',        icon: Settings,        izin: 'super_admin' },
  ] },
]

/** Kelompok menu yang boleh dilihat anggota ini; kelompok kosong tidak ikut. */
export function menuUntuk(role: Role, permissions: WorkspacePermissions, isDemo: boolean) {
  return MENU
    .map((g) => ({ ...g, items: g.items.filter(({ izin, penuh }) =>
      izin === 'super_admin' ? role === 'SUPER_ADMIN' : penuh && !isDemo ? permissions[izin] === 'full' : permissions[izin] !== 'none') }))
    .filter((g) => g.items.length > 0)
}
