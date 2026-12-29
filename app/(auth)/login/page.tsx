'use client'

import { useState, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { PESAN_LAYANAN_OFFLINE, isAuthOffline } from '@/lib/errors'
import { Mail, Lock, Eye, EyeOff } from 'lucide-react'

// Kode ?error= dari /auth/callback dan proxy.ts
const PESAN_ERROR: Record<string, string> = {
  service_unavailable: PESAN_LAYANAN_OFFLINE,
  workspace_failed: 'Workspace gagal dibuat. Belum ada data yang tersimpan, silakan masuk untuk mencoba lagi.',
  verify_failed: 'Link verifikasi tidak valid atau sudah kedaluwarsa.',
  auth_failed: 'Verifikasi gagal. Silakan coba lagi.',
  no_code: 'Link verifikasi tidak lengkap.',
}

function LoginPageContent() {
  const searchParams = useSearchParams()
  const supabase = createClient()
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw]     = useState(false)
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState(PESAN_ERROR[searchParams.get('error') ?? ''] ?? '')
  const from = searchParams.get('from') ?? null

  async function handleLogin() {
    if (!email || !password) { setError('Email dan password wajib diisi'); return }
    setError('')
    setLoading(true)
    const { data, error: authError } = await supabase.auth.signInWithPassword({ email, password })
    if (authError || !data.user) {
      setError(isAuthOffline(authError) ? PESAN_LAYANAN_OFFLINE
        : authError?.message === 'Email not confirmed'
        ? 'Email belum diverifikasi. Cek inbox Anda.'
        : 'Email atau password salah')
      setLoading(false)
      return
    }
    window.location.href = from && from.startsWith('/w/') ? from : '/'
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6"
      style={{ background: 'var(--canvas)' }}>

      <div className="w-full max-w-[400px] relative z-10">
        <div className="text-center mb-10">
          <div className="inline-flex relative mb-5">
            <div className="w-[74px] h-[74px] rounded-3xl flex items-center justify-center"
              style={{ background:'#ffffff', boxShadow: 'var(--shadow-kartu)', padding:'10px' }}>
              <img src="/logo.png" alt="Ruang Qurban" style={{ width:'100%', height:'100%', objectFit:'contain' }} />
            </div>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight" style={{ color:'var(--heading)', letterSpacing:'-0.5px' }}>
            Ruang Qurban
          </h1>
          <p className="text-sm mt-2" style={{ color:'var(--muted)' }}>Sistem Manajemen Kepanitiaan Qurban</p>
        </div>

        <div className="rounded-3xl p-8"
          style={{ background:'var(--surface)', border:'1px solid var(--border)', boxShadow: 'var(--shadow-modal)' }}>

          <p className="text-xs font-bold uppercase tracking-widest mb-6" style={{ color:'var(--muted)', letterSpacing:'0.8px' }}>
            Masuk ke Akun Anda
          </p>

          {error && (
            <div className="text-sm rounded-xl px-4 py-3 mb-5"
              style={{ background:'var(--gagal-soft)', border:'1px solid var(--gagal-line)', color:'var(--gagal)' }}>
              {error}
            </div>
          )}

          {/* Email */}
          <div className="mb-4">
            <label className="block text-xs font-bold uppercase tracking-widest mb-2"
              style={{ color:'var(--muted)', letterSpacing:'0.8px' }}>Email</label>
            <div className="relative">
              <Mail size={15} className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color:'var(--muted)' }} />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
                placeholder="panitia@masjid.com"
                className="w-full rounded-xl pl-11 pr-4 py-3 text-sm outline-none"
                style={{ background:'var(--surface)', border:'1px solid var(--border)', color:'var(--heading)' }}
              />
            </div>
          </div>

          {/* Password + eye toggle */}
          <div className="mb-5">
            <label className="block text-xs font-bold uppercase tracking-widest mb-2"
              style={{ color:'var(--muted)', letterSpacing:'0.8px' }}>Password</label>
            <div className="relative">
              <Lock size={15} className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color:'var(--muted)' }} />
              <input
                type={showPw ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
                placeholder="••••••••"
                className="w-full rounded-xl pl-11 pr-11 py-3 text-sm outline-none"
                style={{ background:'var(--surface)', border:'1px solid var(--border)', color:'var(--heading)' }}
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-4 top-1/2 -translate-y-1/2"
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: 'var(--muted)', display: 'flex', alignItems: 'center' }}
              >
                {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          <div className="flex justify-end mb-5">
            <a href="/forgot-password" className="text-xs font-semibold"
              style={{ color:'var(--muted)' }}>
              Lupa password?
            </a>
          </div>

          <button
            onClick={handleLogin}
            disabled={loading}
            className="w-full rounded-2xl py-3.5 text-sm font-bold text-white transition-all disabled:opacity-60"
            style={{ background: loading ? 'var(--disabled)' : 'var(--primary-solid)' }}
          >
            {loading ? 'Memproses...' : 'Masuk'}
          </button>
        </div>

        <div className="text-center mt-6 space-y-2">
          <p className="text-sm" style={{ color:'var(--muted)' }}>
            Belum punya akun?{' '}
            <a href="/register" className="font-semibold" style={{ color:'var(--primary-text)' }}>Daftar sekarang</a>
          </p>
          <p className="text-sm" style={{ color:'var(--muted)' }}>
            Jamaah?{' '}
            <a href="/tracking" className="font-semibold" style={{ color:'var(--primary-text)' }}>Cek status hewan qurban Anda →</a>
          </p>
        </div>
      </div>
    </div>
  )
}
export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageContent />
    </Suspense>
  )
}
