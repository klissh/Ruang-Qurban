'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { PESAN_LAYANAN_OFFLINE, isAuthOffline } from '@/lib/errors'
import { Mail, Lock, User, Eye, EyeOff } from 'lucide-react'

const BG = 'var(--canvas)'

export default function RegisterMemberPage() {
  const router  = useRouter()
  const supabase = createClient()
  const [form, setForm] = useState({ nama: '', email: '', password: '', confirmPassword: '' })
  const [showPw, setShowPw]       = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [loading, setLoading]     = useState(false)
  const [error, setError]         = useState('')

  function set(field: string, value: string) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  async function handleDaftar() {
    if (!form.nama || !form.email || !form.password || !form.confirmPassword) {
      setError('Semua field wajib diisi'); return
    }
    if (form.password.length < 6) {
      setError('Password minimal 6 karakter'); return
    }
    if (form.password !== form.confirmPassword) {
      setError('Konfirmasi password tidak cocok'); return
    }
    setError('')
    setLoading(true)

    const { error: signUpError } = await supabase.auth.signUp({
      email: form.email,
      password: form.password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: { nama_lengkap: form.nama },
      },
    })

    if (signUpError) {
      setError(isAuthOffline(signUpError) ? PESAN_LAYANAN_OFFLINE : signUpError.message)
      setLoading(false)
      return
    }

    router.push('/verify-email')
  }

  const inputBase: React.CSSProperties = {
    width: '100%', background: 'var(--surface)',
    border: '1px solid var(--border)', color: 'var(--heading)',
    borderRadius: 12, padding: '11px 42px 11px 42px', fontSize: 13.5, outline: 'none',
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6" style={{ background: BG }}>

      <div className="w-full max-w-[400px] relative z-10">
        <div className="text-center mb-8">
          <div className="inline-flex mb-4">
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center" style={{ background: '#ffffff', boxShadow: 'var(--shadow-kartu)', padding: '8px' }}>
              <img src="/logo.png" alt="Ruang Qurban" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            </div>
          </div>
          <h1 className="text-xl font-extrabold" style={{ color: 'var(--heading)', letterSpacing: '-0.5px' }}>Daftar sebagai Anggota</h1>
          <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>Super Admin workspace akan menambahkan Anda</p>
        </div>

        <div className="rounded-3xl p-7 space-y-4" style={{ background: 'var(--surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-modal)' }}>
          {error && (
            <div className="text-sm rounded-xl px-4 py-3" style={{ background: 'var(--gagal-soft)', border: '1px solid var(--gagal-line)', color: 'var(--gagal)' }}>
              {error}
            </div>
          )}

          {/* Nama */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-widest mb-2" style={{ color: 'var(--muted)' }}>Nama Lengkap</label>
            <div className="relative">
              <User size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--muted)' }} />
              <input type="text" value={form.nama} onChange={(e) => set('nama', e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleDaftar()}
                placeholder="Nama Anda" style={{ ...inputBase, padding: '11px 14px 11px 42px' }} />
            </div>
          </div>

          {/* Email */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-widest mb-2" style={{ color: 'var(--muted)' }}>Email</label>
            <div className="relative">
              <Mail size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--muted)' }} />
              <input type="email" value={form.email} onChange={(e) => set('email', e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleDaftar()}
                placeholder="email@contoh.com" style={{ ...inputBase, padding: '11px 14px 11px 42px' }} />
            </div>
          </div>

          {/* Password */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-widest mb-2" style={{ color: 'var(--muted)' }}>Password</label>
            <div className="relative">
              <Lock size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--muted)' }} />
              <input type={showPw ? 'text' : 'password'} value={form.password}
                onChange={(e) => set('password', e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleDaftar()}
                placeholder="Min. 6 karakter" style={inputBase} />
              <button type="button" onClick={() => setShowPw((v) => !v)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2"
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: 'var(--muted)', display: 'flex' }}>
                {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>

          {/* Konfirmasi Password */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-widest mb-2" style={{ color: 'var(--muted)' }}>Konfirmasi Password</label>
            <div className="relative">
              <Lock size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--muted)' }} />
              <input type={showConfirm ? 'text' : 'password'} value={form.confirmPassword}
                onChange={(e) => set('confirmPassword', e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleDaftar()}
                placeholder="Ulangi password"
                style={{
                  ...inputBase,
                  borderColor: form.confirmPassword
                    ? form.confirmPassword === form.password
                      ? 'var(--primary-line)'
                      : 'var(--gagal-line)'
                    : 'var(--border)',
                }} />
              <button type="button" onClick={() => setShowConfirm((v) => !v)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2"
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: 'var(--muted)', display: 'flex' }}>
                {showConfirm ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            {form.confirmPassword && form.confirmPassword !== form.password && (
              <p style={{ fontSize: 11.5, marginTop: 5, color: 'var(--gagal)', fontWeight: 500 }}>Password tidak cocok</p>
            )}
            {form.confirmPassword && form.confirmPassword === form.password && (
              <p style={{ fontSize: 11.5, marginTop: 5, color: 'var(--primary-text)', fontWeight: 500 }}>✓ Password cocok</p>
            )}
          </div>

          <button
            onClick={handleDaftar}
            disabled={loading}
            className="w-full rounded-2xl py-3.5 text-sm font-bold text-white transition-all disabled:opacity-60 mt-2"
            style={{ background: loading ? 'var(--disabled)' : 'var(--primary-solid)' }}
          >
            {loading ? 'Mendaftar...' : 'Daftar'}
          </button>
        </div>

        <p className="text-center text-xs mt-5" style={{ color: 'var(--muted)' }}>
          <a href="/register" style={{ color: 'var(--primary-text)' }}>Kembali</a> · <a href="/login" style={{ color: 'var(--primary-text)' }}>Sudah punya akun</a>
        </p>
      </div>
    </div>
  )
}
