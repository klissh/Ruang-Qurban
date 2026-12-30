'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { UserPlus, Trash2, ShieldCheck, Pencil } from 'lucide-react'
import { CustomSelect } from '@/components/ui/CustomSelect'
import Link from 'next/link'
import Modal from '@/components/ui/Modal'
import TabKelola from '@/components/dashboard/TabKelola'
import { Isian } from '@/components/ui/kontrol'
import { JUDUL, KARTU, LABEL, LENCANA, TOMBOL, TOMBOL_IKON } from '@/components/ui/gaya'
import { pesanError } from '@/lib/errors'

export interface AnggotaRow {
  id: string; nama_lengkap: string; role: string
  email: string | null; created_at: string
  workspace_role_id: string | null
  workspace_roles: { id: string; nama: string } | null
}
interface WorkspaceRole { id: string; nama: string; is_super_admin: boolean }

interface Props {
  anggotaList: AnggotaRow[]; workspaceRoles: WorkspaceRole[]
  currentUserId: string; isSuperAdmin: boolean; slug: string
}

export default function PanitiaClient({ anggotaList, workspaceRoles, currentUserId, isSuperAdmin, slug }: Props) {
  const router = useRouter()
  const [list, setList]             = useState<AnggotaRow[]>(anggotaList)
  const [showAdd, setShowAdd]       = useState(false)
  const [showEdit, setShowEdit]     = useState(false)
  const [editTarget, setEditTarget] = useState<AnggotaRow | null>(null)
  const [emailInput, setEmailInput] = useState('')
  const [roleId, setRoleId]         = useState(workspaceRoles[0]?.id ?? '')
  const [editRoleId, setEditRoleId] = useState('')
  const [saving, setSaving]         = useState(false)
  const [removing, setRemoving]     = useState<string | null>(null)
  const [updating, setUpdating]     = useState<string | null>(null)

  // ── Guard: apakah sudah ada role? ──────────────────────────────────
  const hasNoRoles = workspaceRoles.length === 0

  function openEdit(a: AnggotaRow) {
    setEditTarget(a)
    setEditRoleId(a.workspace_role_id ?? workspaceRoles[0]?.id ?? '')
    setShowEdit(true)
  }

  // ── Tambah anggota baru ──
  async function handleTambah() {
    if (hasNoRoles) return          // double-guard
    if (!emailInput.trim()) { toast.error('Email wajib diisi'); return }
    setSaving(true)
    try {
      const res  = await fetch('/api/workspace/add-member', {
        method:'POST', headers:{ 'Content-Type':'application/json' },
        body: JSON.stringify({ email: emailInput.trim(), workspace_role_id: roleId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      const wr = workspaceRoles.find((r) => r.id === roleId)
      setList((p) => [...p, { ...data.profile, workspace_roles: wr ? { id:wr.id, nama:wr.nama } : null }])
      setShowAdd(false); setEmailInput('')
      toast.success('Anggota berhasil ditambahkan')
      router.refresh()
    } catch (e) { toast.error(pesanError(e, 'Gagal')) }
    finally { setSaving(false) }
  }

  // ── Update role member yang sudah ada ──
  async function handleUpdateRole() {
    if (!editTarget || !editRoleId) return
    setUpdating(editTarget.id)
    try {
      const res  = await fetch('/api/workspace/update-member', {
        method:'POST', headers:{ 'Content-Type':'application/json' },
        body: JSON.stringify({ user_id: editTarget.id, workspace_role_id: editRoleId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      const wr = workspaceRoles.find((r) => r.id === editRoleId)
      setList((p) => p.map((a) => a.id === editTarget.id
        ? { ...a, role: data.role, workspace_role_id: editRoleId, workspace_roles: wr ? { id:wr.id, nama:wr.nama } : null }
        : a
      ))
      setShowEdit(false); setEditTarget(null)
      toast.success('Role berhasil diperbarui')
      router.refresh()
    } catch (e) { toast.error(pesanError(e, 'Gagal')) }
    finally { setUpdating(null) }
  }

  // ── Hapus anggota ──
  async function handleRemove(userId: string, nama: string) {
    if (!confirm(`Hapus ${nama} dari workspace ini?`)) return
    setRemoving(userId)
    try {
      const res  = await fetch('/api/workspace/remove-member', {
        method:'POST', headers:{ 'Content-Type':'application/json' },
        body: JSON.stringify({ user_id: userId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setList((p) => p.filter((a) => a.id !== userId))
      toast.success(`${nama} telah dikeluarkan dari workspace`)
      router.refresh()
    } catch (e) { toast.error(pesanError(e, 'Gagal')) }
    finally { setRemoving(null) }
  }

  return (
    <div className="animate-slide-up space-y-4">
      {isSuperAdmin && <TabKelola aktif="anggota" slug={slug} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className={JUDUL}>Manajemen Anggota</h1>
          <p className="mt-0.5 text-sm text-muted">{list.length} anggota terdaftar</p>
        </div>
        <button type="button" onClick={() => setShowAdd(true)} disabled={hasNoRoles} className={`${TOMBOL.utama} max-sm:w-full`}>
          <UserPlus size={16} aria-hidden /> Tambah Anggota
        </button>
      </div>

      {hasNoRoles ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-(--proses-line) bg-(--proses-soft) p-4 sm:flex-row sm:items-center">
          <p className="flex-1 text-sm text-body">
            <strong className="text-(--proses)">Belum ada role.</strong> Setiap anggota harus punya role, jadi buat minimal satu role terlebih dahulu.
          </p>
          {isSuperAdmin && <Link href={`/w/${slug}/pengaturan?tab=role`} className={TOMBOL.peringatan}>Buat Role</Link>}
        </div>
      ) : (
        <p className="text-sm text-muted">
          Calon anggota mendaftar dulu di{' '}
          <a href="/register/member" target="_blank" className="font-semibold text-primary-text underline">/register/member</a>, lalu tambahkan emailnya di sini.
        </p>
      )}

      {list.length === 0 && <p className={`${KARTU} px-4 py-10 text-center text-sm text-muted`}>Belum ada anggota</p>}
      <ul className={list.length ? KARTU : undefined}>
        {list.map((a) => {
          const isSA = a.role === 'SUPER_ADMIN'
          const isMe = a.id === currentUserId
          return (
            <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2.5 pl-4 pr-2 last:border-b-0">
              <span aria-hidden className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary-text">
                {a.nama_lengkap.charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-heading">
                  {a.nama_lengkap}{isMe && <span className="ml-1.5 text-xs font-normal text-muted">(Anda)</span>}
                </p>
                <p className="truncate text-xs text-muted">{a.email ?? '-'}</p>
              </div>
              <div className="flex min-h-11 items-center gap-1 max-sm:w-full max-sm:pl-13">
                <span className={`${LENCANA} mr-auto ${isSA ? 'border-(--idle-line) bg-(--idle-soft) text-(--idle)' : 'border-primary-line bg-primary-soft text-primary-text'}`}>
                  <ShieldCheck size={13} aria-hidden />{a.workspace_roles?.nama ?? a.role}
                </span>
                {!isMe && (isSuperAdmin || !isSA) && <>
                  <button type="button" onClick={() => openEdit(a)} disabled={updating === a.id} aria-label={`Ganti role ${a.nama_lengkap}`} className={TOMBOL_IKON}><Pencil size={16} aria-hidden /></button>
                  <button type="button" onClick={() => handleRemove(a.id, a.nama_lengkap)} disabled={removing === a.id} aria-label={`Keluarkan ${a.nama_lengkap}`} className={`${TOMBOL_IKON} text-gagal`}><Trash2 size={16} aria-hidden /></button>
                </>}
              </div>
            </li>
          )
        })}
      </ul>

      {showAdd && (
        <Modal judul="Tambah Anggota" keterangan="Email harus sudah terdaftar dan dikonfirmasi" onClose={() => setShowAdd(false)}
          kaki={<>
            <button type="button" onClick={() => setShowAdd(false)} className={TOMBOL.sekunder}>Batal</button>
            <button type="button" onClick={handleTambah} disabled={saving} className={TOMBOL.utama}>{saving ? 'Menambahkan...' : 'Tambahkan'}</button>
          </>}>
          <div className="space-y-4">
            <Isian label="Email Anggota" type="email" value={emailInput} onChange={(e) => setEmailInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !saving) handleTambah() }} placeholder="anggota@email.com" />
            <div>
              <label htmlFor="role-baru" className={LABEL}>Role</label>
              <CustomSelect id="role-baru" label="Role" value={roleId} onChange={setRoleId} options={workspaceRoles.map((wr) => ({ value: wr.id, label: wr.nama }))} />
            </div>
          </div>
        </Modal>
      )}

      {showEdit && editTarget && (
        <Modal judul="Ganti Role" keterangan={editTarget.nama_lengkap} onClose={() => setShowEdit(false)}
          kaki={<>
            <button type="button" onClick={() => setShowEdit(false)} className={TOMBOL.sekunder}>Batal</button>
            <button type="button" onClick={handleUpdateRole} disabled={updating === editTarget.id} className={TOMBOL.utama}>{updating === editTarget.id ? 'Menyimpan...' : 'Simpan Role'}</button>
          </>}>
          <label htmlFor="role-ganti" className={LABEL}>Pilih Role Baru</label>
          <CustomSelect id="role-ganti" label="Role baru" value={editRoleId} onChange={setEditRoleId} options={workspaceRoles.map((wr) => ({ value: wr.id, label: wr.nama }))} />
        </Modal>
      )}
    </div>
  )
}
