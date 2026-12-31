'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import Modal from '@/components/ui/Modal'
import ThemeToggle from '@/components/ui/ThemeToggle'
import TabKelola, { type TabKunci } from '@/components/dashboard/TabKelola'
import { Isian, salin } from '@/components/ui/kontrol'
import { JUDUL, KARTU, TOMBOL } from '@/components/ui/gaya'
import { pesanError } from '@/lib/errors'
import type { WorkspacePermissions as Permissions } from '@/lib/permissions'
import type { JenisHewan, Kurir, Paket, PengaturanDaftar } from '@/types'
import KatalogPermintaan from './KatalogPermintaan'
import PendaftaranOnline from './PendaftaranOnline'

interface WorkspaceRole {
  id: string; nama: string; permissions: Permissions
  is_super_admin: boolean; created_at: string
}
interface Workspace { id: string; nama: string; slug: string; created_at: string }

const DEFAULT_PERMS: Permissions = {
  analitik:'none', data_hewan:'none', status:'none',
  pengantaran:'none', log:'none', arsip:'none', manajemen_anggota:'none',
}

const PAGES_CFG: { key: keyof Permissions; label: string; hasVisitor: boolean }[] = [
  { key:'analitik',          label:'Ringkasan',          hasVisitor:true  },
  { key:'data_hewan',        label:'Data Hewan',         hasVisitor:true  },
  { key:'status',            label:'Progres Sembelih',       hasVisitor:true  },
  { key:'pengantaran',       label:'Pengantaran',        hasVisitor:true  },
  { key:'log',               label:'Log Aktivitas',      hasVisitor:false },
  { key:'arsip',             label:'Arsip Periode',      hasVisitor:true  },
  { key:'manajemen_anggota', label:'Manajemen Anggota',  hasVisitor:false },
]

const TINGKAT = [
  { nilai: 'none', label: 'Tidak Ada', warna: 'text-gagal' },
  { nilai: 'visitor', label: 'Lihat', warna: 'text-(--proses)' },
  { nilai: 'full', label: 'Penuh', warna: 'text-primary-text' },
] as const

// ── RoleModal ──────────────────────────────────────────────────────────────────
function RoleModal({ role, onClose, onSave }: {
  role: Partial<WorkspaceRole> | null; onClose: () => void; onSave: (r: WorkspaceRole) => void
}) {
  const isEdit = !!role?.id
  const [nama, setNama]     = useState(role?.nama ?? '')
  const [perms, setPerms]   = useState<Permissions>({ ...DEFAULT_PERMS, ...role?.permissions })
  const [saving, setSaving] = useState(false)

  async function handleSave() {
    if (!nama.trim()) { toast.error('Nama role wajib diisi'); return }
    setSaving(true)
    try {
      const url    = isEdit ? `/api/workspace/roles/${role!.id}` : '/api/workspace/roles'
      const method = isEdit ? 'PUT' : 'POST'
      const res  = await fetch(url, { method, headers:{ 'Content-Type':'application/json' }, body: JSON.stringify({ nama: nama.trim(), permissions: perms }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      onSave(data.role)
      toast.success(isEdit ? 'Role diperbarui' : 'Role dibuat')
    } catch (e) { toast.error(pesanError(e, 'Gagal menyimpan role')) }
    finally { setSaving(false) }
  }

  return (
    <Modal kunci judul={isEdit ? 'Edit Role' : 'Buat Role Baru'} lebar="max-w-lg" onClose={onClose}
      kaki={<>
        <button type="button" onClick={onClose} className={TOMBOL.sekunder}>Batal</button>
        <button type="button" onClick={handleSave} disabled={saving} className={TOMBOL.utama}>
          {saving ? 'Menyimpan...' : (isEdit ? 'Simpan Perubahan' : 'Buat Role')}
        </button>
      </>}>
      <Isian label="Nama Role" value={nama} onChange={(e) => setNama(e.target.value)} placeholder="contoh: Kurir, Panitia Utama" />
      <h3 className="mb-1.5 mt-4 text-sm font-semibold text-body">Akses Halaman</h3>
      <div className="overflow-hidden rounded-xl border border-line">
        <div aria-hidden className="grid grid-cols-[1fr_repeat(3,3.75rem)] items-center border-b border-line bg-surface-2 py-2 pl-3 text-xs font-bold sm:grid-cols-[1fr_repeat(3,5rem)]">
          <span className="text-body">Halaman</span>
          {TINGKAT.map(({ label, warna }) => <span key={label} className={`text-center ${warna}`}>{label}</span>)}
        </div>
        {PAGES_CFG.map(({ key, label, hasVisitor }) => (
          <fieldset key={key} className="border-b border-line last:border-b-0">
            <legend className="sr-only">{label}</legend>
            <div className="grid grid-cols-[1fr_repeat(3,3.75rem)] items-center pl-3 sm:grid-cols-[1fr_repeat(3,5rem)]">
              <span aria-hidden className="text-sm text-body">{label}</span>
              {TINGKAT.map(({ nilai, label: tingkat }) => nilai === 'visitor' && !hasVisitor
                ? <span key={nilai} aria-hidden className="text-center text-sm text-muted">-</span>
                : (
                  <label key={nilai} htmlFor={`izin-${key}-${nilai}`} className="flex min-h-11 cursor-pointer items-center justify-center hover:bg-surface-2">
                    <span className="sr-only">{tingkat}</span>
                    <input id={`izin-${key}-${nilai}`} type="radio" name={`izin-${key}`} checked={perms[key] === nilai}
                      onChange={() => setPerms((p) => ({ ...p, [key]: nilai }))} className="h-5 w-5 cursor-pointer accent-(--primary-solid)" />
                  </label>
                ))}
            </div>
          </fieldset>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">Tidak Ada: menu disembunyikan. Lihat: bisa membuka, tidak bisa mengubah. Penuh: bisa mengubah data.</p>
    </Modal>
  )
}

// ── Info masjid ────────────────────────────────────────────────────────────────
function InfoMasjid({ workspace }: { workspace: Workspace }) {
  const router = useRouter()
  const [nama, setNama]         = useState(workspace.nama)
  const [saving, setSaving]     = useState(false)
  const [tersalin, setTersalin] = useState(false)
  const berubah = nama.trim() !== workspace.nama

  async function handleSimpanNama() {
    if (!berubah || saving) return
    if (nama.trim().length < 3) { toast.error('Nama masjid minimal 3 huruf'); return }
    setSaving(true)
    try {
      const res  = await fetch('/api/workspace', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nama: nama.trim() }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setNama(data.nama)
      toast.success('Nama masjid diperbarui')
      router.refresh() // nama di header dan sidebar
    } catch (e) { toast.error(pesanError(e, 'Gagal mengganti nama masjid')) }
    finally { setSaving(false) }
  }

  async function handleSalin() {
    if (!await salin(`${window.location.origin}/tracking`)) return
    setTersalin(true)
    setTimeout(() => setTersalin(false), 2000)
  }

  return (
    <div className="space-y-3">
      <section className={`${KARTU} flex flex-col gap-3 p-4 sm:flex-row sm:items-end`}>
        <div className="flex-1">
          <Isian label="Nama Masjid" value={nama} maxLength={255} onChange={(e) => setNama(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleSimpanNama() }} />
        </div>
        <button type="button" onClick={handleSimpanNama} disabled={!berubah || saving} className={TOMBOL.utama}>{saving ? 'Menyimpan...' : 'Simpan Nama'}</button>
      </section>

      <section className={`${KARTU} flex flex-col gap-3 p-4 sm:flex-row sm:items-center`}>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-body">Link Tracking Publik</h2>
          <p className="mt-0.5 text-sm text-muted">Bagikan ke jamaah. Mereka membukanya lalu memasukkan kode tracking masing-masing.</p>
        </div>
        <button type="button" onClick={handleSalin} className={`${TOMBOL.sekunder} sm:min-w-52`}>
          {tersalin ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
          <span aria-live="polite">{tersalin ? 'Tersalin!' : 'Salin Link Tracking'}</span>
        </button>
      </section>

      <section className={`${KARTU} flex flex-col gap-3 p-4 sm:flex-row sm:items-center`}>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-body">Tema Tampilan</h2>
          <p className="mt-0.5 text-sm text-muted">Terang atau gelap, tersimpan di perangkat ini saja.</p>
        </div>
        <div className="rounded-xl border border-line-strong sm:min-w-52"><ThemeToggle denganLabel /></div>
      </section>

      <section className={`${KARTU} p-4`}>
        <h2 className="mb-2 text-sm font-semibold text-body">Info Workspace</h2>
        <dl className="text-sm">
          {[
            ['Slug (URL)', workspace.slug],
            ['URL Dashboard', `/w/${workspace.slug}`],
            ['ID Workspace', workspace.id],
            ['Dibuat', new Date(workspace.created_at).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })],
          ].map(([label, nilai]) => (
            <div key={label} className="flex flex-col border-t border-line py-2 last:pb-0 sm:flex-row sm:justify-between sm:gap-4">
              <dt className="text-muted">{label}</dt>
              <dd className="break-all font-medium text-body">{nilai}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  )
}

// ── PengaturanClient ───────────────────────────────────────────────────────────
export default function PengaturanClient({ tab, workspace, pengaturanDaftar, paket, paketTerpakai, itemTerpakai, roles: initialRoles, kurirList: initialKurirList }: {
  tab: Exclude<TabKunci, 'anggota'>; workspace: Workspace; pengaturanDaftar: PengaturanDaftar; paket: Paket[]; paketTerpakai: string[]; itemTerpakai: Map<string, Set<JenisHewan>>; roles: WorkspaceRole[]; kurirList: Kurir[]
}) {
  const router = useRouter()
  const [formKotor, setFormKotor] = useState(false)
  const [chipKotor, setChipKotor] = useState(false)
  const [tujuan, setTujuan]       = useState<string | null>(null) // tautan yang diklik saat ada isian belum disimpan
  const kotor = formKotor || chipKotor
  const [roles, setRoles]         = useState<WorkspaceRole[]>(initialRoles)
  const [modalRole, setModalRole] = useState<Partial<WorkspaceRole> | null>(null)
  const [showModal, setShowModal] = useState(false)
  const [deleting, setDeleting]   = useState<string | null>(null)

  // ── State Kurir ──────────────────────────────────────────────────────────────
  const [kurirList, setKurirList]       = useState<Kurir[]>(initialKurirList)
  const [showKurirModal, setShowKurirModal] = useState(false)
  const [editKurir, setEditKurir]       = useState<Kurir | null>(null)
  const [kurirNama, setKurirNama]       = useState('')
  const [kurirHp, setKurirHp]           = useState('')
  const [savingKurir, setSavingKurir]   = useState(false)
  const [deletingKurir, setDeletingKurir] = useState<string | null>(null)

  // Berlaku untuk semua tautan di halaman: tab, menu samping, navigasi bawah, dan laci menu
  useEffect(() => {
    if (!kotor) return
    const tutup = (e: BeforeUnloadEvent) => e.preventDefault()
    const klik = (e: MouseEvent) => {
      const a = (e.target as Element).closest('a')
      if (!a || e.ctrlKey || e.metaKey || e.shiftKey || a.target === '_blank' || a.download || a.origin !== location.origin) return // tab baru tidak membuang isian
      if (a.pathname + a.search === location.pathname + location.search) return
      e.preventDefault()
      e.stopPropagation() // tahap capture: Link, laci menu, dan NavigationProgress tidak ikut menanggapi
      a.closest('dialog')?.close()
      setTujuan(a.pathname + a.search)
    }
    window.addEventListener('beforeunload', tutup)
    document.addEventListener('click', klik, true)
    return () => { window.removeEventListener('beforeunload', tutup); document.removeEventListener('click', klik, true) }
  }, [kotor])

  // ── Role CRUD ────────────────────────────────────────────────────────────────
  async function handleDelete(r: WorkspaceRole) {
    if (r.is_super_admin) { toast.error('Role Super Admin tidak bisa dihapus'); return }
    if (!confirm(`Hapus role "${r.nama}"?`)) return
    setDeleting(r.id)
    try {
      const res  = await fetch(`/api/workspace/roles/${r.id}`, { method:'DELETE' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setRoles((p) => p.filter((x) => x.id !== r.id))
      toast.success(`Role "${r.nama}" dihapus`)
      router.refresh()
    } catch (e) { toast.error(pesanError(e, 'Gagal menghapus role')) }
    finally { setDeleting(null) }
  }

  function handleSaved(saved: WorkspaceRole) {
    setRoles((p) => {
      const i = p.findIndex((r) => r.id === saved.id)
      if (i >= 0) { const n = [...p]; n[i] = saved; return n }
      return [...p, saved]
    })
    setShowModal(false)
    router.refresh()
  }

  // ── Kurir CRUD ───────────────────────────────────────────────────────────────
  function openKurirModal(k?: Kurir) {
    setEditKurir(k ?? null)
    setKurirNama(k?.nama ?? '')
    setKurirHp(k?.no_hp ?? '')
    setShowKurirModal(true)
  }

  async function handleSaveKurir() {
    if (!kurirNama.trim()) { toast.error('Nama kurir wajib diisi'); return }
    setSavingKurir(true)
    try {
      const method = editKurir ? 'PATCH' : 'POST'
      const body = { id: editKurir?.id, nama: kurirNama.trim(), no_hp: kurirHp.trim() }
      const res  = await fetch('/api/kurir', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      if (editKurir) {
        setKurirList((p) => p.map((k) => k.id === data.kurir.id ? data.kurir : k))
        toast.success('Kurir diperbarui')
      } else {
        setKurirList((p) => [...p, data.kurir].sort((a, b) => a.nama.localeCompare(b.nama)))
        toast.success('Kurir ditambahkan')
      }
      setShowKurirModal(false)
      router.refresh()
    } catch (e) { toast.error(pesanError(e, 'Gagal')) }
    finally { setSavingKurir(false) }
  }

  async function handleDeleteKurir(id: string, nama: string) {
    if (!confirm(`Hapus kurir "${nama}"?`)) return
    setDeletingKurir(id)
    try {
      const res = await fetch(`/api/kurir?id=${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error()
      setKurirList((p) => p.filter((k) => k.id !== id))
      toast.success(`${nama} dihapus`)
      router.refresh()
    } catch { toast.error('Gagal menghapus kurir') }
    finally { setDeletingKurir(null) }
  }

  const daftarKosong = (teks: string) => <p className={`${KARTU} px-4 py-10 text-center text-sm text-muted`}>{teks}</p>
  const barisDaftar = 'flex items-center gap-2 border-b border-line py-2 pl-4 pr-2 last:border-b-0'

  return (
    <div className="animate-slide-up space-y-4">
      <TabKelola aktif={tab} slug={workspace.slug} />
      <h1 className={JUDUL}>Pengaturan</h1>

      {tab === 'info' && <InfoMasjid key={workspace.nama} workspace={workspace} />}

      {tab === 'pendaftaran' && (
        <div className="space-y-3">
          <PendaftaranOnline slug={workspace.slug} awal={pengaturanDaftar} paketAwal={paket} paketTerpakai={paketTerpakai} onKotor={setFormKotor} />
          <KatalogPermintaan awal={pengaturanDaftar} terpakai={itemTerpakai} onKotor={setChipKotor} />
        </div>
      )}

      {tab === 'role' && <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">{roles.length} role tersedia</p>
          <button type="button" onClick={() => { setModalRole({}); setShowModal(true) }} className={TOMBOL.utama}><Plus size={16} aria-hidden /> Buat Role Baru</button>
        </div>
        {roles.length === 0 ? daftarKosong('Belum ada role') : (
          <ul className={KARTU}>
            {roles.map((r) => {
              const izin = Object.values(r.permissions)
              return (
                <li key={r.id} className={barisDaftar}>
                  <div className="min-w-0 flex-1 py-1">
                    <p className="text-sm font-semibold text-heading">{r.nama}</p>
                    <p className="text-xs text-muted">
                      {izin.filter((v) => v === 'full').length} penuh · {izin.filter((v) => v === 'visitor').length} lihat saja{r.is_super_admin && ' · Role sistem'}
                    </p>
                  </div>
                  {!r.is_super_admin && <>
                    <button type="button" onClick={() => { setModalRole(r); setShowModal(true) }} aria-label={`Edit role ${r.nama}`} className={`${TOMBOL.sekunder} px-3`}><Pencil size={15} aria-hidden /><span className="hidden sm:inline">Edit</span></button>
                    <button type="button" onClick={() => handleDelete(r)} disabled={deleting === r.id} aria-label={`Hapus role ${r.nama}`} className={`${TOMBOL.bahayaLembut} px-3`}><Trash2 size={15} aria-hidden /><span className="hidden sm:inline">Hapus</span></button>
                  </>}
                </li>
              )
            })}
          </ul>
        )}
      </>}

      {tab === 'kurir' && <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">Pilihan pengantar di halaman Pengantaran</p>
          <button type="button" onClick={() => openKurirModal()} className={TOMBOL.utama}><Plus size={16} aria-hidden /> Tambah Kurir</button>
        </div>
        {kurirList.length === 0 ? daftarKosong('Belum ada kurir') : (
          <ul className={KARTU}>
            {kurirList.map((k) => (
              <li key={k.id} className={barisDaftar}>
                <div className="min-w-0 flex-1 py-1">
                  <p className="text-sm font-semibold text-heading">{k.nama}</p>
                  {k.no_hp && <p className="text-xs text-muted">{k.no_hp}</p>}
                </div>
                <button type="button" onClick={() => openKurirModal(k)} aria-label={`Edit ${k.nama}`} className={`${TOMBOL.sekunder} px-3`}><Pencil size={15} aria-hidden /><span className="hidden sm:inline">Edit</span></button>
                <button type="button" onClick={() => handleDeleteKurir(k.id, k.nama)} disabled={deletingKurir === k.id} aria-label={`Hapus ${k.nama}`} className={`${TOMBOL.bahayaLembut} px-3`}><Trash2 size={15} aria-hidden /><span className="hidden sm:inline">Hapus</span></button>
              </li>
            ))}
          </ul>
        )}
      </>}

      {tujuan && (
        <Modal judul="Perubahan Belum Disimpan" onClose={() => setTujuan(null)}
          kaki={<div className="flex flex-wrap gap-2.5 *:flex-auto">
            <button type="button" onClick={() => setTujuan(null)} className={TOMBOL.sekunder}>Tetap di Sini</button>
            <button type="button" onClick={() => { setTujuan(null); router.push(tujuan) }} className={TOMBOL.bahaya}>Buang Perubahan &amp; Pindah</button>
          </div>}>
          <p className="text-sm">Isian di tab Pendaftaran belum disimpan dan akan hilang bila Anda pindah halaman.</p>
        </Modal>
      )}

      {showModal && <RoleModal role={modalRole} onClose={() => setShowModal(false)} onSave={handleSaved} />}

      {showKurirModal && (
        <Modal judul={editKurir ? 'Edit Kurir' : 'Tambah Kurir'} onClose={() => setShowKurirModal(false)}
          kaki={<>
            <button type="button" onClick={() => setShowKurirModal(false)} className={TOMBOL.sekunder}>Batal</button>
            <button type="button" onClick={handleSaveKurir} disabled={savingKurir} className={TOMBOL.utama}>{savingKurir ? 'Menyimpan...' : (editKurir ? 'Simpan' : 'Tambahkan')}</button>
          </>}>
          <div className="space-y-4">
            <Isian label="Nama Kurir" value={kurirNama} onChange={(e) => setKurirNama(e.target.value)} placeholder="Nama lengkap pengantar"
              onKeyDown={(e) => { if (e.key === 'Enter' && !savingKurir) handleSaveKurir() }} />
            <Isian label="No. HP (opsional)" type="tel" value={kurirHp} onChange={(e) => setKurirHp(e.target.value)} placeholder="08xxxxxxxxxx"
              onKeyDown={(e) => { if (e.key === 'Enter' && !savingKurir) handleSaveKurir() }} />
          </div>
        </Modal>
      )}
    </div>
  )
}
