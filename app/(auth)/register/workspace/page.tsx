'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { periksaSandi, SandiBaru } from '@/components/auth/IsianSandi'
import KerangkaAuth, { Galat, TAUTAN } from '@/components/auth/KerangkaAuth'
import { TOMBOL } from '@/components/ui/gaya'
import { Isian } from '@/components/ui/kontrol'
import { pesanDaftar, simpanVerifikasi } from '@/lib/auth'
import { PESAN_INTERNET_PUTUS, PESAN_LAYANAN_OFFLINE } from '@/lib/errors'
import { createClient } from '@/lib/supabase/client'

function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .slice(0, 40)
}

type HasilSlug = 'tersedia' | 'terpakai' | 'layanan_mati' | 'internet_putus'
async function cekSlug(slug: string): Promise<HasilSlug> {
  try {
    const res = await fetch(`/api/check-slug?slug=${encodeURIComponent(slug)}`)
    if (!res.ok) return 'layanan_mati'
    return (await res.json()).available ? 'tersedia' : 'terpakai'
  } catch {
    return 'internet_putus'
  }
}

export default function RegisterWorkspacePage() {
  const router = useRouter()
  const [form, setForm] = useState({ nama: '', email: '', sandi: '', ulang: '', masjid: '', slug: '' })
  const [slugManual, setSlugManual] = useState(false)
  const [hasilSlug, setHasilSlug] = useState<{ slug: string; hasil: HasilSlug } | null>(null)
  const [memuat, setMemuat] = useState(false)
  const [error, setError] = useState('')
  const isi = (kolom: keyof typeof form) => (nilai: string) => setForm((f) => ({ ...f, [kolom]: nilai }))
  const statusSlug = hasilSlug?.slug === form.slug ? hasilSlug.hasil : 'memeriksa'

  useEffect(() => {
    const { slug } = form
    if (!slug) return
    const timer = setTimeout(async () => setHasilSlug({ slug, hasil: await cekSlug(slug) }), 600)
    return () => clearTimeout(timer)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya perubahan slug yang perlu diperiksa
  }, [form.slug])

  async function daftar(e: React.FormEvent) {
    e.preventDefault()
    const nama = form.nama.trim(), email = form.email.trim(), masjid = form.masjid.trim(), { slug } = form
    const salah = !nama || !email || !masjid || !slug ? 'Lengkapi semua isian dulu' : periksaSandi(form.sandi, form.ulang)
    if (salah) { setError(salah); return }
    setError('')
    setMemuat(true)

    const hasil = await cekSlug(slug)
    if (hasil !== 'tersedia') {
      setError(hasil === 'internet_putus' ? PESAN_INTERNET_PUTUS : hasil === 'layanan_mati' ? PESAN_LAYANAN_OFFLINE
        : `Alamat "${slug}" sudah dipakai masjid lain. Ubah alamatnya sedikit.`)
      setMemuat(false)
      return
    }

    const { error: gagal } = await createClient().auth.signUp({
      email,
      password: form.sandi,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: { nama_lengkap: nama, is_workspace_creator: true, pending_workspace_name: masjid, pending_workspace_slug: slug },
      },
    })
    if (gagal) {
      setError(pesanDaftar(gagal))
      setMemuat(false)
      return
    }
    simpanVerifikasi({ email, dikirimPada: Date.now() })
    router.push('/verify-email')
  }

  return (
    <KerangkaAuth judul="Daftarkan Masjid" keterangan="Anda menjadi Super Admin dan bisa menambahkan panitia lain sesudahnya."
      kaki={<p><Link href="/register" className={TAUTAN}>Kembali</Link> atau <Link href="/login" className={TAUTAN}>masuk dengan akun yang ada</Link></p>}>
      <form onSubmit={daftar} noValidate className="space-y-4">
        <Galat>{error}</Galat>
        <Isian label="Nama Masjid" autoComplete="organization" required maxLength={255} value={form.masjid}
          onChange={(e) => { const masjid = e.target.value; setForm((f) => ({ ...f, masjid, slug: slugManual ? f.slug : slugify(masjid) })) }} />
        <div>
          <Isian label="Alamat Halaman Masjid" autoCapitalize="none" autoComplete="off" spellCheck={false} required value={form.slug}
            petunjuk={`Huruf kecil, angka, dan tanda hubung. Pendaftaran online nanti di /daftar/${form.slug || 'nama-masjid'}`}
            onChange={(e) => { setSlugManual(true); isi('slug')(slugify(e.target.value)) }} />
          <p role="status" className={`mt-1 text-xs font-semibold ${statusSlug === 'tersedia' ? 'text-primary-text' : statusSlug === 'terpakai' ? 'text-gagal' : 'text-muted'}`}>
            {form.slug && { memeriksa: 'Memeriksa ketersediaan...', tersedia: 'Alamat tersedia', terpakai: 'Alamat sudah dipakai masjid lain',
              layanan_mati: 'Ketersediaan belum bisa diperiksa', internet_putus: 'Ketersediaan belum bisa diperiksa' }[statusSlug]}
          </p>
        </div>
        <Isian label="Nama Lengkap Anda" autoComplete="name" required maxLength={255} value={form.nama} onChange={(e) => isi('nama')(e.target.value)} />
        <Isian label="Email" type="email" autoComplete="email" inputMode="email" required value={form.email} onChange={(e) => isi('email')(e.target.value)} />
        <SandiBaru sandi={form.sandi} ulang={form.ulang} onSandi={isi('sandi')} onUlang={isi('ulang')} />
        <button type="submit" disabled={memuat || statusSlug === 'terpakai'} className={`${TOMBOL.utama} w-full`}>{memuat ? 'Mendaftarkan...' : 'Daftarkan Masjid'}</button>
      </form>
    </KerangkaAuth>
  )
}
